import { z, type ZodRawShape } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ProjectContext } from '../project/ProjectContext.js';

/** What a tool handler returns: compact text for the agent + structured JSON. */
export interface ToolResult {
  text: string;
  data: Record<string, unknown>;
}

/** A registered tool, decoupled from the MCP server so it can be unit-tested. */
export interface ArchoraTool {
  name: string;
  title: string;
  description: string;
  /** Register this tool on an MCP server bound to `ctx`. */
  register(server: McpServer, ctx: ProjectContext): void;
  /** Run the handler directly (parses `rawArgs` against the input schema). */
  invoke(ctx: ProjectContext, rawArgs?: unknown): Promise<ToolResult>;
}

export interface ToolDefinition<Shape extends ZodRawShape> {
  name: string;
  title: string;
  description: string;
  inputSchema: Shape;
  run: (ctx: ProjectContext, args: z.infer<z.ZodObject<Shape>>) => Promise<ToolResult>;
}

/**
 * Monomorphic view of `McpServer.registerTool`. The SDK's overload is generic
 * over the input shape; calling it from inside a generic helper widens the
 * shape to `ZodRawShape` and breaks callback inference. We parse args ourselves
 * with the captured zod schema, so the loose signature is accurate here.
 */
type RegisterToolFn = (
  name: string,
  config: { title?: string; description?: string; inputSchema?: ZodRawShape },
  cb: (args: Record<string, unknown>) => Promise<{
    content: Array<{ type: 'text'; text: string }>;
    structuredContent?: Record<string, unknown>;
  }>,
) => void;

export function defineTool<Shape extends ZodRawShape>(def: ToolDefinition<Shape>): ArchoraTool {
  const schema = z.object(def.inputSchema);
  return {
    name: def.name,
    title: def.title,
    description: def.description,
    register(server, ctx) {
      const registerTool = server.registerTool.bind(server) as unknown as RegisterToolFn;
      registerTool(
        def.name,
        {
          title: def.title,
          description: def.description,
          inputSchema: def.inputSchema,
        },
        async (args) => {
          const result = await def.run(ctx, schema.parse(args));
          return {
            content: [{ type: 'text', text: result.text }],
            structuredContent: result.data,
          };
        },
      );
    },
    async invoke(ctx, rawArgs) {
      return def.run(ctx, schema.parse(rawArgs ?? {}));
    },
  };
}
