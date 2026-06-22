import os from 'node:os';
import path from 'node:path';

/** Agents whose config is a project-relative JSON file with a `mcpServers` map. */
export type JsonAgentPreset = 'cursor' | 'claude' | 'mcp';
/** Codex stores MCP servers in a global TOML file, so it is handled separately. */
export type AgentPreset = JsonAgentPreset | 'codex';

export interface PresetTarget {
  /** Config file path, relative to the project root. */
  file: string;
  /** Whether the server entry nests under a `mcpServers` map. */
  description: string;
}

export const PRESET_TARGETS: Record<JsonAgentPreset, PresetTarget> = {
  cursor: { file: path.join('.cursor', 'mcp.json'), description: 'Cursor project MCP config' },
  claude: { file: 'claude_desktop_config.json', description: 'Claude Desktop config' },
  mcp: { file: 'mcp.json', description: 'Generic MCP config' },
};

/** Absolute path of Codex's `config.toml`, honoring the `CODEX_HOME` override. */
export function codexConfigPath(): string {
  const home = process.env.CODEX_HOME ?? path.join(os.homedir(), '.codex');
  return path.join(home, 'config.toml');
}

export interface ServerEntry {
  command: string;
  args: string[];
}

/** The `archora` server entry both presets share. */
export function serverEntry(root: string): ServerEntry {
  return {
    command: 'npx',
    args: ['-y', '@archora/context', '--root', root],
  };
}

/**
 * Merge the archora server into an existing config object (or a fresh one),
 * preserving any other servers the user already configured. All three presets
 * use the `{ mcpServers: { ... } }` shape.
 */
export function mergeConfig(existing: unknown, root: string): { mcpServers: Record<string, ServerEntry> } {
  const base =
    existing && typeof existing === 'object'
      ? (existing as { mcpServers?: Record<string, ServerEntry> })
      : {};
  return {
    ...base,
    mcpServers: {
      ...(base.mcpServers ?? {}),
      archora: serverEntry(root),
    },
  };
}

function tomlString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * The `[mcp_servers.archora]` table for Codex's `config.toml`. Codex config is
 * global, and it launches MCP servers with the active project as their working
 * directory — so by default we omit `--root` and let the server analyze that
 * project. Pass `root` only to pin the server to one fixed project.
 */
export function codexServerBlock(root?: string): string {
  const baseArgs = ['-y', '@archora/context'];
  const args = (root === undefined ? baseArgs : [...baseArgs, '--root', root])
    .map(tomlString)
    .join(', ');
  return `[mcp_servers.archora]\ncommand = ${tomlString('npx')}\nargs = [${args}]\n`;
}

/**
 * Merge the archora server into an existing Codex `config.toml`. Codex config is
 * TOML, so we edit text rather than re-serialize: replace a prior
 * `[mcp_servers.archora]` table in place and leave everything else untouched.
 */
export function mergeCodexToml(existing: string | undefined, root?: string): string {
  const block = codexServerBlock(root);
  if (!existing || existing.trim() === '') {
    return block;
  }

  const lines = existing.split('\n');
  const headerIdx = lines.findIndex((line) => line.trim() === '[mcp_servers.archora]');
  if (headerIdx === -1) {
    return `${existing.replace(/\s*$/, '')}\n\n${block}`;
  }

  // Our table spans from its header to the next table header (or end of file).
  let end = headerIdx + 1;
  for (; end < lines.length; end += 1) {
    const line = lines[end];
    if (line === undefined || line.trimStart().startsWith('[')) break;
  }
  const before = lines.slice(0, headerIdx);
  const after = lines.slice(end);
  const rebuilt = [...before, block.trimEnd(), ...after].join('\n');
  return `${rebuilt.replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '')}\n`;
}
