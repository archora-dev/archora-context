import { defineTool } from './types.js';
import { mapInput } from '../format/schema.js';
import {
  compose,
  countByLayer,
  list,
  moduleLabel,
  section,
  summarizeCycles,
} from '../format/compact.js';

export const mapTool = defineTool({
  name: 'archora_map',
  title: 'Architecture map',
  description:
    'High-level architecture overview of the project: layers and module counts, dependency ' +
    'cycles, hot zones, architecture grade, and contract/layer violations. Call this first to ' +
    '"see" the project before making changes.',
  inputSchema: mapInput,
  async run(ctx, args) {
    const scan = await ctx.getScan();
    const full = args.depth === 'full';

    const layers = countByLayer(scan.modules);
    const cycles = summarizeCycles(scan);
    const layerViolations = scan.layerViolations;
    const layerErrors = layerViolations.filter((v) => v.severity === 'error').length;
    const contractErrors = scan.contractViolations.filter((v) => v.severity === 'error').length;

    const hotZones = scan.hotZones.slice(0, full ? 10 : 5).map((id) => {
      const metric = scan.metrics[id];
      return {
        id,
        fanIn: metric?.fanIn ?? 0,
        fanOut: metric?.fanOut ?? 0,
        hotnessScore: metric?.hotnessScore ?? 0,
      };
    });

    const namedCycles = full
      ? scan.cycles.slice(0, 8).map((c) => ({
          id: c.id,
          severity: c.severity,
          modules: c.modules,
          suggestedBreakpoint: c.suggestedBreakpoint ?? null,
        }))
      : [];

    const text = compose([
      `${scan.project.name} (${scan.project.detectedFramework}) — grade ${scan.archDebt.grade} ` +
        `(debt ${scan.archDebt.score}/100), ${scan.modules.length} modules, ${scan.edges.length} edges`,
      section('Layers', [
        list(layers, 8, (l) => `${l.layer}:${l.modules}`),
      ]),
      section('Cycles', [
        cycles.total === 0
          ? 'none'
          : `${cycles.total} (${cycles.direct} direct, ${cycles.indirect} indirect)`,
        ...namedCycles.map((c) => `${c.severity}: ${list(c.modules, 5, (m) => m)}`),
      ]),
      section('Hot zones', hotZones.map((h) => `${moduleLabel(scan, h.id)} (in ${h.fanIn}/out ${h.fanOut})`)),
      section('Violations', [
        `layer: ${layerViolations.length} (${layerErrors} error)`,
        `contract: ${scan.contractViolations.length} (${contractErrors} error)`,
      ]),
      scan.configStatus?.state === 'loaded'
        ? `Config: ${scan.configStatus.file ?? '.archora.json'}`
        : 'Config: none (using default layer rules)',
    ]);

    return {
      text,
      data: {
        project: {
          name: scan.project.name,
          framework: scan.project.detectedFramework,
          modules: scan.modules.length,
          edges: scan.edges.length,
        },
        grade: scan.archDebt.grade,
        debtScore: scan.archDebt.score,
        debtBreakdown: scan.archDebt.breakdown,
        layers,
        cycles: { ...cycles, named: namedCycles },
        hotZones,
        violations: {
          layer: { total: layerViolations.length, errors: layerErrors },
          contract: { total: scan.contractViolations.length, errors: contractErrors },
        },
        config: scan.configStatus ?? { state: 'not-configured', file: null },
      },
    };
  },
});
