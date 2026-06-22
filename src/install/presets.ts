import path from 'node:path';

export type AgentPreset = 'cursor' | 'claude' | 'mcp';

export interface PresetTarget {
  /** Config file path, relative to the project root. */
  file: string;
  /** Whether the server entry nests under a `mcpServers` map. */
  description: string;
}

export const PRESET_TARGETS: Record<AgentPreset, PresetTarget> = {
  cursor: { file: path.join('.cursor', 'mcp.json'), description: 'Cursor project MCP config' },
  claude: { file: 'claude_desktop_config.json', description: 'Claude Desktop config' },
  mcp: { file: 'mcp.json', description: 'Generic MCP config' },
};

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
