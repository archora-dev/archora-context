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

test('rejects an unknown agent', async () => {
  await expect(runInit({ root: dir, agent: 'bogus' })).rejects.toThrow(/Unknown agent/);
});
