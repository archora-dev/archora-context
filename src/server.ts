import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ProjectContext } from './project/ProjectContext.js';
import { registerTools } from './tools/index.js';
import { TOOL_VERSION } from './version.js';

export interface ServerOptions {
  root: string;
  watch?: boolean;
}

export function createServer(ctx: ProjectContext): McpServer {
  const server = new McpServer(
    { name: 'archora-context', version: TOOL_VERSION },
    {
      instructions:
        'Archora Context exposes the project architecture (layers, dependency graph, contracts, ' +
        'impact, hot zones). Call archora_map first to see the project. Before creating a file ' +
        'call archora_where_to_put and archora_find_existing; before adding an import call ' +
        'archora_check_edit; before editing a shared module call archora_impact.',
    },
  );
  registerTools(server, ctx);
  return server;
}

/** Boot a stdio MCP server for `root` and start watching the tree. */
export async function startStdioServer(options: ServerOptions): Promise<void> {
  const ctx = new ProjectContext(options.root, { watch: options.watch ?? true });
  ctx.start();

  const server = createServer(ctx);
  const transport = new StdioServerTransport();

  const shutdown = async (): Promise<void> => {
    await ctx.close();
    await server.close();
  };
  process.on('SIGINT', () => void shutdown().finally(() => process.exit(0)));
  process.on('SIGTERM', () => void shutdown().finally(() => process.exit(0)));

  await server.connect(transport);
}
