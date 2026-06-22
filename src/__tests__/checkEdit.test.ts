import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ProjectContext } from '../project/ProjectContext.js';
import { checkEditTool } from '../tools/checkEdit.js';
import { sampleContext } from './helpers.js';

let ctx: ProjectContext;

beforeAll(() => {
  ctx = sampleContext();
});

afterAll(async () => {
  await ctx.close();
});

describe('archora_check_edit', () => {
  test('blocks an edge that would create a cycle', async () => {
    const { data, text } = await checkEditTool.invoke(ctx, {
      from: 'src/entities/user.ts',
      to: 'src/features/auth/login.ts',
      kind: 'import',
    });
    expect(data.createsCycle).toBe(true);
    expect(data.verdict).toBe('block');
    expect(data.cyclePath).toEqual(
      expect.arrayContaining(['src/features/auth/login.ts', 'src/entities/user.ts']),
    );
    expect(text).toContain('BLOCK');
  });

  test('blocks a layer inversion (shared importing app)', async () => {
    const { data } = await checkEditTool.invoke(ctx, {
      from: 'src/shared/utils.ts',
      to: 'src/app/config.ts',
      kind: 'import',
    });
    const violation = data.layerViolation as { severity: string } | null;
    expect(violation?.severity).toBe('error');
    expect(data.verdict).toBe('block');
    // app/config imports nothing, so this is a pure layer error with no cycle.
    expect(data.createsCycle).toBe(false);
  });

  test('allows a top-down edge', async () => {
    const { data } = await checkEditTool.invoke(ctx, {
      from: 'src/app/main.ts',
      to: 'src/shared/utils.ts',
      kind: 'import',
    });
    expect(data.verdict).toBe('ok');
    expect(data.createsCycle).toBe(false);
    expect(data.layerViolation).toBeNull();
  });
});
