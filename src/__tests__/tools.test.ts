import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ProjectContext } from '../project/ProjectContext.js';
import { mapTool } from '../tools/map.js';
import { impactTool } from '../tools/impact.js';
import { findExistingTool } from '../tools/findExisting.js';
import { whereToPutTool } from '../tools/whereToPut.js';
import { rulesTool } from '../tools/rules.js';
import { sampleContext } from './helpers.js';

let ctx: ProjectContext;

beforeAll(() => {
  ctx = sampleContext();
});

afterAll(async () => {
  await ctx.close();
});

describe('archora_map', () => {
  test('summarizes layers, cycles and grade', async () => {
    const { text, data } = await mapTool.invoke(ctx, {});
    expect(data.project).toMatchObject({ modules: 8 });
    const cycles = data.cycles as { total: number };
    expect(cycles.total).toBe(1);
    const layers = data.layers as Array<{ layer: string }>;
    expect(layers.map((l) => l.layer)).toEqual(
      expect.arrayContaining(['shared', 'features', 'entities', 'app']),
    );
    expect(text).toContain('grade');
  });
});

describe('archora_impact', () => {
  test('reports importers of a shared module', async () => {
    const { data } = await impactTool.invoke(ctx, { path: 'src/shared/utils.ts' });
    expect(data.found).toBe(true);
    expect(data.importers).toEqual(
      expect.arrayContaining(['src/entities/user.ts', 'src/features/auth/login.ts']),
    );
  });

  test('suggests matches for an unknown path', async () => {
    const { data } = await impactTool.invoke(ctx, { path: 'does/not/exist.ts' });
    expect(data.found).toBe(false);
  });
});

describe('archora_find_existing', () => {
  test('finds the user entity', async () => {
    const { data } = await findExistingTool.invoke(ctx, { query: 'user' });
    const results = data.results as Array<{ id: string }>;
    expect(results.some((r) => r.id === 'src/entities/user.ts')).toBe(true);
  });
});

describe('archora_where_to_put', () => {
  test('routes a feature near existing neighbours', async () => {
    const { data } = await whereToPutTool.invoke(ctx, {
      description: 'authentication login flow',
      kind: 'feature',
    });
    expect(data.recommendedLayer).toBe('features');
    expect(data.folder).toBe('src/features/');
  });
});

describe('archora_rules', () => {
  test('falls back to default layer rules with no config', async () => {
    const { data } = await rulesTool.invoke(ctx, {});
    expect(data.configured).toBe(false);
    expect(data.layerOrder).toContain('features');
  });
});
