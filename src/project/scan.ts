import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createNodeFsFileSource } from '@archora/core/analyzer/sources/nodeFsFileSource';
import { analyzeWithCache, type AnalyzeWithCacheResult } from '@archora/core/cache';
import { TOOL_VERSION } from '../version.js';

const CONFIG_FILES = ['.archora.json', 'archora.config.json'];
const TSCONFIG_FILES = ['tsconfig.json', 'tsconfig.base.json', 'jsconfig.json'];

async function readFirst(root: string, names: string[]): Promise<string | undefined> {
  for (const name of names) {
    try {
      return await fs.readFile(path.join(root, name), 'utf8');
    } catch {
      /* try next */
    }
  }
  return undefined;
}

async function readPackageDeps(root: string): Promise<string | undefined> {
  try {
    const raw = await fs.readFile(path.join(root, 'package.json'), 'utf8');
    const pkg = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    return JSON.stringify({
      dependencies: pkg.dependencies ?? {},
      devDependencies: pkg.devDependencies ?? {},
    });
  } catch {
    return undefined;
  }
}

/**
 * Run the analyzer for `root` through the core disk cache. The cache owns the
 * stat-diff + incremental recompute, so repeated calls with no file changes
 * return the previous `ScanResult` without re-parsing. Cache-key inputs
 * (tsconfig, package deps, archora config) are folded in so config edits
 * invalidate correctly.
 */
export async function scanProject(root: string): Promise<AnalyzeWithCacheResult> {
  const absRoot = path.resolve(root);
  const source = await createNodeFsFileSource({ rootPath: absRoot });

  const [tsconfigText, packageDeps, frontScopeConfigText] = await Promise.all([
    readFirst(absRoot, TSCONFIG_FILES),
    readPackageDeps(absRoot),
    readFirst(absRoot, CONFIG_FILES),
  ]);

  return analyzeWithCache(source, {
    rootPath: absRoot,
    toolVersion: TOOL_VERSION,
    topHotZones: 10,
    ...(tsconfigText !== undefined ? { tsconfigText } : {}),
    ...(packageDeps !== undefined ? { packageDeps } : {}),
    ...(frontScopeConfigText !== undefined ? { frontScopeConfigText } : {}),
  });
}
