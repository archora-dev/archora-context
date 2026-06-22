import { buildImpactView, findModuleMatches, resolveImpactTarget } from '@archora/core';
import { defineTool } from './types.js';
import { impactInput } from '../format/schema.js';
import { compose, list, section } from '../format/compact.js';

export const impactTool = defineTool({
  name: 'archora_impact',
  title: 'Change impact',
  description:
    'What breaks if you change a module: direct importers, transitive blast radius, fan-in/out, ' +
    'cycles and layer violations it touches, and an overall risk level. Call before editing a ' +
    'module you do not own.',
  inputSchema: impactInput,
  async run(ctx, args) {
    const scan = await ctx.getScan();
    const target = resolveImpactTarget(scan, args.path);

    if (!target) {
      const matches = findModuleMatches(scan, args.path, 8);
      return {
        text: compose([
          `No module matches "${args.path}".`,
          section('Did you mean', matches.length ? [list(matches, 8, (m) => m)] : ['(no close matches)']),
        ]),
        data: { found: false, query: args.path, suggestions: matches },
      };
    }

    const view = buildImpactView(scan, target);
    ctx.log.record('archora_impact', `${view.target} risk ${view.risk} (${view.affectedModules.length} affected)`);
    const text = compose([
      `${view.target} — risk ${view.risk.toUpperCase()} ` +
        `(fan-in ${view.metrics.fanIn}, fan-out ${view.metrics.fanOut}, ` +
        `instability ${view.metrics.instability.toFixed(2)})`,
      section('Direct importers', [list(view.importers, 10, (m) => m)]),
      section(`Transitive blast radius (${view.affectedModules.length})`, [
        list(view.affectedModules, 12, (m) => m),
      ]),
      view.affectedAreas.length ? section('Affected areas', [list(view.affectedAreas, 10, (a) => a)]) : null,
      view.cyclesTouched.length
        ? section('Cycles touched', [list(view.cyclesTouched, 6, (c) => c)])
        : null,
      view.violationsTouched ? `Layer violations touching target: ${view.violationsTouched}` : null,
    ]);

    return {
      text,
      data: {
        found: true,
        target: view.target,
        risk: view.risk,
        metrics: view.metrics,
        importers: view.importers,
        imports: view.imports,
        affectedModules: view.affectedModules,
        affectedAreas: view.affectedAreas,
        affectedFolders: view.affectedFolders,
        cyclesTouched: view.cyclesTouched,
        violationsTouched: view.violationsTouched,
      },
    };
  },
});
