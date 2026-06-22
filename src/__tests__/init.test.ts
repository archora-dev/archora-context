import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { runInit } from '../install/init.js';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'archora-init-'));
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

test('writes a generic mcp.json with the archora server', async () => {
  const result = await runInit({ root: dir });
  expect(result.agent).toBe('mcp');
  expect(result.created).toBe(true);

  const written = JSON.parse(await fs.readFile(path.join(dir, 'mcp.json'), 'utf8')) as {
    mcpServers: Record<string, { command: string; args: string[] }>;
  };
  expect(written.mcpServers.archora?.command).toBe('npx');
  expect(written.mcpServers.archora?.args).toContain('@archora/context');
});

test('writes the cursor preset under .cursor/', async () => {
  await runInit({ root: dir, agent: 'cursor' });
  const exists = await fs
    .access(path.join(dir, '.cursor', 'mcp.json'))
    .then(() => true)
    .catch(() => false);
  expect(exists).toBe(true);
});

test('preserves existing servers when merging', async () => {
  await fs.writeFile(
    path.join(dir, 'mcp.json'),
    JSON.stringify({ mcpServers: { other: { command: 'foo', args: [] } } }),
    'utf8',
  );
  await runInit({ root: dir });
  const written = JSON.parse(await fs.readFile(path.join(dir, 'mcp.json'), 'utf8')) as {
    mcpServers: Record<string, unknown>;
  };
  expect(Object.keys(written.mcpServers).sort()).toEqual(['archora', 'other']);
});

test('writes a Codex config.toml that follows cwd (no pinned root by default)', async () => {
  const codexHome = await fs.mkdtemp(path.join(os.tmpdir(), 'archora-codex-'));
  vi.stubEnv('CODEX_HOME', codexHome);
  try {
    const result = await runInit({ root: dir, agent: 'codex' });
    expect(result.agent).toBe('codex');
    expect(result.configPath).toBe(path.join(codexHome, 'config.toml'));

    const toml = await fs.readFile(result.configPath, 'utf8');
    expect(toml).toContain('[mcp_servers.archora]');
    expect(toml).toContain('command = "npx"');
    expect(toml).toContain('"@archora/context"');
    expect(toml).not.toContain('--root');
    expect(toml).not.toContain(dir);
  } finally {
    vi.unstubAllEnvs();
    await fs.rm(codexHome, { recursive: true, force: true });
  }
});

test('pins the root in the Codex config when requested', async () => {
  const codexHome = await fs.mkdtemp(path.join(os.tmpdir(), 'archora-codex-'));
  vi.stubEnv('CODEX_HOME', codexHome);
  try {
    await runInit({ root: dir, agent: 'codex', pinRoot: true });
    const toml = await fs.readFile(path.join(codexHome, 'config.toml'), 'utf8');
    expect(toml).toContain('--root');
    expect(toml).toContain(dir);
  } finally {
    vi.unstubAllEnvs();
    await fs.rm(codexHome, { recursive: true, force: true });
  }
});

test('replaces the archora table but preserves other Codex servers', async () => {
  const codexHome = await fs.mkdtemp(path.join(os.tmpdir(), 'archora-codex-'));
  vi.stubEnv('CODEX_HOME', codexHome);
  try {
    await fs.writeFile(
      path.join(codexHome, 'config.toml'),
      'model = "o4"\n\n[mcp_servers.other]\ncommand = "foo"\nargs = []\n\n[mcp_servers.archora]\ncommand = "stale"\nargs = ["old"]\n',
      'utf8',
    );
    await runInit({ root: dir, agent: 'codex' });
    const toml = await fs.readFile(path.join(codexHome, 'config.toml'), 'utf8');
    expect(toml).toContain('model = "o4"');
    expect(toml).toContain('[mcp_servers.other]');
    expect(toml).toContain('command = "foo"');
    expect(toml).not.toContain('stale');
    expect(toml).not.toContain('"old"');
    expect(toml).toContain('"@archora/context"');
    // Exactly one archora table remains.
    expect(toml.match(/\[mcp_servers\.archora\]/g)).toHaveLength(1);
  } finally {
    vi.unstubAllEnvs();
    await fs.rm(codexHome, { recursive: true, force: true });
  }
});

test('rejects an unknown agent', async () => {
  await expect(runInit({ root: dir, agent: 'bogus' })).rejects.toThrow(/Unknown agent/);
});
