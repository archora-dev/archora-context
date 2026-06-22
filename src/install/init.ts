import { promises as fs } from 'node:fs';
import path from 'node:path';
import { mergeConfig, PRESET_TARGETS, type AgentPreset } from './presets.js';

export interface InitOptions {
  root: string;
  agent?: string;
}

export interface InitResult {
  agent: AgentPreset;
  configPath: string;
  created: boolean;
  detected: {
    hasTsconfig: boolean;
    hasArchoraConfig: boolean;
  };
}

function resolveAgent(agent: string | undefined): AgentPreset {
  switch (agent) {
    case 'cursor':
    case 'claude':
    case 'mcp':
      return agent;
    case undefined:
      return 'mcp';
    default:
      throw new Error(`Unknown agent "${agent}". Use one of: cursor, claude, mcp.`);
  }
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readJson(p: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(p, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Write (or update) an agent MCP config that runs this server against `root`.
 * Merges into any existing config so other servers are preserved.
 */
export async function runInit(options: InitOptions): Promise<InitResult> {
  const agent = resolveAgent(options.agent);
  const root = path.resolve(options.root);
  const target = PRESET_TARGETS[agent];
  const configPath = path.join(root, target.file);

  const [hasTsconfig, hasArchoraConfig] = await Promise.all([
    exists(path.join(root, 'tsconfig.json')),
    exists(path.join(root, '.archora.json')).then(
      (v) => v || exists(path.join(root, 'archora.json')),
    ),
  ]);

  const existed = await exists(configPath);
  const existing = existed ? await readJson(configPath) : undefined;
  const merged = mergeConfig(existing, root);

  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');

  const result: InitResult = {
    agent,
    configPath,
    created: !existed,
    detected: { hasTsconfig, hasArchoraConfig },
  };

  process.stdout.write(
    `archora-context: ${existed ? 'updated' : 'wrote'} ${target.description} at ${configPath}\n` +
      `  project: ${root}\n` +
      `  tsconfig: ${hasTsconfig ? 'yes' : 'no'}, .archora.json: ${hasArchoraConfig ? 'yes' : 'no'}\n` +
      `  restart your agent to load the "archora" MCP server.\n`,
  );

  return result;
}
