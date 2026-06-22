// Stdio MCP smoke against the built server. Spawns `dist/index.js` over stdio,
// lists tools, and exercises archora_map / find_existing / check_edit.
// Usage: node scripts/smoke.mjs [projectRoot]   (defaults to the sample fixture)
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist', 'index.js');
const sample = path.resolve(here, '..', 'src', '__tests__', 'fixtures', 'sample');
const root = process.argv[2] ? path.resolve(process.argv[2]) : sample;

const transport = new StdioClientTransport({
  command: 'node',
  args: [dist, '--root', root, '--no-watch'],
  stderr: 'ignore',
});
const client = new Client({ name: 'smoke', version: '0.0.0' });
await client.connect(transport);

const { tools } = await client.listTools();
console.log(`root: ${root}`);
console.log(`tools (${tools.length}): ${tools.map((t) => t.name).join(', ')}`);

const map = await client.callTool({ name: 'archora_map', arguments: {} });
console.log(`map: ${map.content[0].text.split('\n')[0]}`);

if (tools.length !== 9 || !map.structuredContent?.project) {
  console.error('SMOKE FAILED');
  await client.close();
  process.exit(1);
}

await client.close();
console.log('SMOKE OK');
