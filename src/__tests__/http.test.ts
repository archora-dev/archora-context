import { afterAll, beforeAll, expect, test } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { startHttpServer } from '../http.js';
import { SAMPLE_ROOT } from './helpers.js';

const PORT = 39177;
let client: Client;

beforeAll(async () => {
  await startHttpServer({ root: SAMPLE_ROOT, watch: false, port: PORT, host: '127.0.0.1' });
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`));
  client = new Client({ name: 'http-test', version: '0.0.0' });
  await client.connect(transport as unknown as Parameters<typeof client.connect>[0]);
});

afterAll(async () => {
  await client.close();
});

test('serves tools over HTTP', async () => {
  const { tools } = await client.listTools();
  expect(tools.length).toBe(9);
  expect(tools.map((t) => t.name)).toContain('archora_map');
});

test('answers archora_map over HTTP', async () => {
  const result = await client.callTool({ name: 'archora_map', arguments: {} });
  const structured = result.structuredContent as { project?: { modules?: number } };
  expect(structured.project?.modules).toBe(8);
});
