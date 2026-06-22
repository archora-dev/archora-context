import path from 'node:path';

export interface ParsedArgv {
  command: 'serve' | 'init' | 'license' | 'baseline';
  root: string;
  watch: boolean;
  transport: 'stdio' | 'http';
  /** HTTP transport port (default 3917). */
  port: number;
  /** HTTP transport host (default 127.0.0.1). */
  host?: string;
  /** Agent preset requested for `init` (cursor / claude / codex / mcp). */
  agent?: string;
  /** Whether `--root` was passed explicitly (vs. defaulted to cwd). */
  rootProvided: boolean;
  /** Sub-action for `license` (activate / status / deactivate). */
  licenseAction?: 'activate' | 'status' | 'deactivate';
  /** License key argument for `license activate`. */
  licenseKey?: string;
  /** Output path for `baseline`. */
  baselineOut?: string;
  help: boolean;
}

/**
 * Minimal flag parser — no dependency needed for the handful of options we
 * support. `archora-context [init] [--root <dir>] [--no-watch] [--agent <name>]`.
 */
export function parseArgv(argv: string[]): ParsedArgv {
  const result: ParsedArgv = {
    command: 'serve',
    root: process.cwd(),
    watch: true,
    transport: 'stdio',
    port: 3917,
    rootProvided: false,
    help: false,
  };

  const args = [...argv];
  if (args[0] === 'init') {
    result.command = 'init';
    args.shift();
  } else if (args[0] === 'serve') {
    args.shift();
  } else if (args[0] === 'baseline') {
    result.command = 'baseline';
    args.shift();
  } else if (args[0] === 'license') {
    result.command = 'license';
    const action = args[1];
    if (action === 'activate' || action === 'status' || action === 'deactivate') {
      result.licenseAction = action;
      const key = args[2];
      if (action === 'activate' && key && !key.startsWith('-')) {
        result.licenseKey = key;
      }
    }
    // The license command takes no other flags; stop further parsing.
    args.length = 0;
  }

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    switch (arg) {
      case '--root':
      case '-r': {
        const value = args[i + 1];
        if (value) {
          result.root = path.resolve(value);
          result.rootProvided = true;
          i += 1;
        }
        break;
      }
      case '--no-watch':
        result.watch = false;
        break;
      case '--watch':
        result.watch = true;
        break;
      case '--agent':
      case '-a': {
        const value = args[i + 1];
        if (value) {
          result.agent = value;
          i += 1;
        }
        break;
      }
      case '--transport': {
        const value = args[i + 1];
        if (value === 'http' || value === 'stdio') {
          result.transport = value;
          i += 1;
        }
        break;
      }
      case '--port': {
        const value = args[i + 1];
        const port = Number(value);
        if (Number.isInteger(port) && port > 0) {
          result.port = port;
          i += 1;
        }
        break;
      }
      case '--host': {
        const value = args[i + 1];
        if (value) {
          result.host = value;
          i += 1;
        }
        break;
      }
      case '--out': {
        const value = args[i + 1];
        if (value) {
          result.baselineOut = value;
          i += 1;
        }
        break;
      }
      case '--help':
      case '-h':
        result.help = true;
        break;
      default:
        break;
    }
  }

  return result;
}

export const HELP_TEXT = `archora-context — MCP server giving AI agents architectural context.

Usage:
  archora-context [--root <dir>] [--no-watch]   Start the MCP server (stdio)
  archora-context --transport http [--port N]   Start the MCP server (HTTP, shared/remote)
  archora-context init [--agent <name>]         Write an agent MCP config
  archora-context baseline [--out <file>]       Write a scan snapshot for review baselines
  archora-context license activate <key>        Activate a Team license
  archora-context license status                Show license status
  archora-context license deactivate            Remove the stored license

Options:
  -r, --root <dir>      Project root to analyze (default: cwd)
      --no-watch        Do not watch the filesystem; rescan on demand
      --transport <t>   stdio (default) | http
      --port <n>        HTTP port (default 3917)
      --host <h>        HTTP host (default 127.0.0.1)
      --out <file>      baseline: output path (default .archora/baseline.json)
  -a, --agent <name>    init: cursor | claude | codex | mcp (default: mcp)
  -h, --help            Show this help
`;
