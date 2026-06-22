import { afterAll, beforeAll, expect, test } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../server.js';
import { ProjectContext } from '../project/ProjectContext.js';
import { sampleContext } from './helpers.js';

let ctx: ProjectContext;
let client: Client;

beforeAll(async () => {
  ctx = sampleContext();
  const server = createServer(ctx);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});

afterAll(async () => {
  await client.close();
  await ctx.close();
});

test('lists all read-only and team tools', async () => {
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  expect(names).toEqual(
    [
      'archora_check_edit',
      'archora_find_existing',
      'archora_impact',
      'archora_map',
      'archora_review_self',
      'archora_rules',
      'archora_session_log',
      'archora_team_rules',
      'archora_where_to_put',
    ].sort(),
  );
});

test('archora_map returns text and structured content over the wire', async () => {
  const result = await client.callTool({ name: 'archora_map', arguments: {} });
  const content = result.content as Array<{ type: string; text?: string }>;
  expect(content[0]?.type).toBe('text');
  expect(content[0]?.text).toContain('grade');
  const structured = result.structuredContent as { project?: { modules?: number } };
  expect(structured.project?.modules).toBe(8);
});
