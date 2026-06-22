import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { ProjectContext } from './project/ProjectContext.js';
import { createServer } from './server.js';

export interface HttpServerOptions {
  root: string;
  watch?: boolean;
  port: number;
  host?: string;
}

const MCP_PATH = '/mcp';

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  if (chunks.length === 0) return undefined;
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function sendError(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }));
}

/**
 * Streamable HTTP transport for shared/remote use: one server process and one
 * shared ProjectContext (so the scan cache and session audit log are team-wide),
 * with a session per connected client. Local single-developer use stays on stdio.
 */
export async function startHttpServer(options: HttpServerOptions): Promise<void> {
  const host = options.host ?? '127.0.0.1';
  const ctx = new ProjectContext(options.root, { watch: options.watch ?? true });
  ctx.start();

  const transports = new Map<string, StreamableHTTPServerTransport>();

  const http = createHttpServer((req, res) => {
    void handle(req, res).catch((err: unknown) => {
      if (!res.headersSent) sendError(res, 500, err instanceof Error ? err.message : 'Internal error');
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? host}`);
    if (url.pathname !== MCP_PATH) {
      sendError(res, 404, `Not found. Use ${MCP_PATH}`);
      return;
    }

    const sessionId = req.headers['mcp-session-id'];
    const sid = Array.isArray(sessionId) ? sessionId[0] : sessionId;

    // Reuse an existing session transport for follow-up POST/GET/DELETE.
    if (sid && transports.has(sid)) {
      const body = req.method === 'POST' ? await readJsonBody(req) : undefined;
      await transports.get(sid)!.handleRequest(req, res, body);
      return;
    }

    if (req.method !== 'POST') {
      sendError(res, 400, 'Missing or unknown mcp-session-id');
      return;
    }

    const body = await readJsonBody(req);
    if (sid || !isInitializeRequest(body)) {
      sendError(res, 400, 'Missing or unknown mcp-session-id');
      return;
    }

    // New session: spin up a transport + server bound to the shared context.
    const transport: StreamableHTTPServerTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (id: string): void => {
        transports.set(id, transport);
      },
    });
    transport.onclose = (): void => {
      if (transport.sessionId) transports.delete(transport.sessionId);
    };
    const server = createServer(ctx);
    // The SDK transport's getter/setter `onclose` clashes with the optional
    // `onclose?` on the Transport param under exactOptionalPropertyTypes.
    await server.connect(transport as unknown as Parameters<typeof server.connect>[0]);
    await transport.handleRequest(req, res, body);
  }

  await new Promise<void>((resolve) => {
    http.listen(options.port, host, resolve);
  });
  process.stderr.write(`archora-context: HTTP transport on http://${host}:${options.port}${MCP_PATH}\n`);

  const shutdown = (): void => {
    http.close();
    void ctx.close();
  };
  process.on('SIGINT', () => {
    shutdown();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    shutdown();
    process.exit(0);
  });
}
