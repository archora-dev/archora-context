import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  codexConfigPath,
  mergeCodexToml,
  mergeConfig,
  PRESET_TARGETS,
  type AgentPreset,
} from './presets.js';

export interface InitOptions {
  root: string;
  agent?: string;
  /**
   * Codex only: pin the server to this `root` instead of letting it follow the
   * active project's working directory. Set when `--root` is passed explicitly.
   */
  pinRoot?: boolean;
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
    case 'codex':
      return agent;
    case undefined:
      return 'mcp';
    default:
      throw new Error(`Unknown agent "${agent}". Use one of: cursor, claude, codex, mcp.`);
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

async function readText(p: string): Promise<string | undefined> {
  try {
    return await fs.readFile(p, 'utf8');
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

  const [hasTsconfig, hasArchoraConfig] = await Promise.all([
    exists(path.join(root, 'tsconfig.json')),
    exists(path.join(root, '.archora.json')).then(
      (v) => v || exists(path.join(root, 'archora.json')),
    ),
  ]);

  const configPath =
    agent === 'codex' ? codexConfigPath() : path.join(root, PRESET_TARGETS[agent].file);
  const description = agent === 'codex' ? 'Codex MCP config' : PRESET_TARGETS[agent].description;
  const existed = await exists(configPath);

  await fs.mkdir(path.dirname(configPath), { recursive: true });
  if (agent === 'codex') {
    const pinned = options.pinRoot ? root : undefined;
    await fs.writeFile(configPath, mergeCodexToml(await readText(configPath), pinned), 'utf8');
  } else {
    const existing = existed ? await readJson(configPath) : undefined;
    await fs.writeFile(
      configPath,
      `${JSON.stringify(mergeConfig(existing, root), null, 2)}\n`,
      'utf8',
    );
  }

  const result: InitResult = {
    agent,
    configPath,
    created: !existed,
    detected: { hasTsconfig, hasArchoraConfig },
  };

  const scope =
    agent === 'codex' && !options.pinRoot
      ? '  follows the project Codex is launched in (cwd); pass --root to pin one project.\n'
      : `  project: ${root}\n`;

  process.stdout.write(
    `archora-context: ${existed ? 'updated' : 'wrote'} ${description} at ${configPath}\n` +
      scope +
      `  tsconfig: ${hasTsconfig ? 'yes' : 'no'}, .archora.json: ${hasArchoraConfig ? 'yes' : 'no'}\n` +
      `  restart your agent to load the "archora" MCP server.\n`,
  );

  return result;
}
