import { afterEach, describe, expect, test } from 'vitest';
import { ProjectContext } from '../project/ProjectContext.js';
import { sampleContext } from './helpers.js';

let ctx: ProjectContext | undefined;

afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

describe('ProjectContext', () => {
  test('reuses the scan when nothing changed', async () => {
    ctx = sampleContext();
    const first = await ctx.getScan();
    const second = await ctx.getScan();
    // No file change -> same in-memory object, no recompute.
    expect(second).toBe(first);
  });

  test('dedupes concurrent first scans', async () => {
    ctx = sampleContext();
    const [a, b] = await Promise.all([ctx.getScan(), ctx.getScan()]);
    expect(a).toBe(b);
  });
});
