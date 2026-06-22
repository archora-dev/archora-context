import { promises as fs } from 'node:fs';
import path from 'node:path';
import { buildReviewRiskView, diffScans } from '@archora/core';
import type { ScanResult } from '@archora/core/analyzer';
import { defineTool } from '../types.js';
import { withTeamGate } from './gate.js';
import { reviewSelfInput } from '../../format/schema.js';
import { compose, list, section } from '../../format/compact.js';

/** Load a baseline scan from a JSON file (raw ScanResult or a report envelope). */
async function loadBaseline(root: string, file: string): Promise<ScanResult | null> {
  try {
    const raw = JSON.parse(await fs.readFile(path.resolve(root, file), 'utf8')) as
      | ScanResult
      | { scan?: ScanResult };
    const scan = 'scan' in raw && raw.scan ? raw.scan : (raw as ScanResult);
    return scan && Array.isArray(scan.modules) ? scan : null;
  } catch {
    return null;
  }
}

export const reviewSelfTool = defineTool({
  name: 'archora_review_self',
  title: 'Self-review (Team)',
  description:
    'Architecture risk self-review before you commit: a risk score and level, the reasons behind ' +
    'it, prioritized "check this first" modules, and concrete guided actions. Optionally focus on ' +
    'the files you changed. Team tier.',
  inputSchema: reviewSelfInput,
  run: withTeamGate(async (ctx, args) => {
    const scan = await ctx.getScan();

    const baseline = args.baseline ? await loadBaseline(ctx.root, args.baseline) : null;
    const diff = baseline ? diffScans(baseline, scan) : null;
    const view = buildReviewRiskView(scan, baseline ? { baseline, diff } : {});

    const changed = args.changedFiles;
    const touches = (id: string): boolean =>
      !changed || changed.length === 0 || changed.some((f) => id === f || id.includes(f) || f.includes(id));

    const checkFirst = view.checkFirst.filter(touches);
    const actions = view.guidedActions.filter((a) => touches(a.target));

    ctx.log.record('archora_review_self', `risk ${view.level} (${view.score})`);

    const baselineNote = args.baseline && !baseline ? `(baseline ${args.baseline} not found — reviewing current state)` : null;
    const baselineLine = view.baseline
      ? `vs baseline: +${view.baseline.newCycles} cycles, +${view.baseline.addedModules}/~${view.baseline.changedModules} modules`
      : null;

    const text = compose([
      `Architecture risk: ${view.level.toUpperCase()} (${view.score}/100)`,
      view.summary,
      baselineLine,
      baselineNote,
      view.reasons.length ? section('Why', view.reasons.slice(0, 6)) : null,
      checkFirst.length ? section('Check first', [list(checkFirst, 8, (m) => m)]) : null,
      actions.length
        ? section(
            'Guided actions',
            actions.slice(0, 6).map((a) => `[${a.kind}] ${a.title} — ${a.action} (${a.target})`),
          )
        : null,
      view.regressions.length ? section('Regressions', view.regressions.slice(0, 5)) : null,
    ]);

    return {
      text,
      data: {
        score: view.score,
        level: view.level,
        summary: view.summary,
        reasons: view.reasons,
        checkFirst,
        guidedActions: actions,
        affectedAreas: view.affectedAreas,
        regressions: view.regressions,
        baseline: view.baseline ?? null,
        baselineRequested: args.baseline ?? null,
        focusedOn: changed ?? null,
      },
    };
  }),
});
