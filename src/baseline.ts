import { promises as fs } from 'node:fs';
import path from 'node:path';
import { buildJsonReport } from '@archora/core';
import { scanProject } from './project/scan.js';
import { TOOL_VERSION } from './version.js';

export interface BaselineOptions {
  root: string;
  out?: string;
}

const DEFAULT_OUT = path.join('.archora', 'baseline.json');

/**
 * Write a scan snapshot of `root` to a JSON file. Use it on your main branch,
 * then pass the file to `archora_review_self { baseline }` to review a branch
 * against it.
 */
export async function runBaseline(options: BaselineOptions): Promise<string> {
  const root = path.resolve(options.root);
  const out = path.resolve(root, options.out ?? DEFAULT_OUT);

  const { scan } = await scanProject(root);
  const report = buildJsonReport(scan, { appVersion: TOOL_VERSION, pretty: true });

  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, report, 'utf8');

  process.stdout.write(`archora-context: wrote baseline (${scan.modules.length} modules) to ${out}\n`);
  return out;
}
