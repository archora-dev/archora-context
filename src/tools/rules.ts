import { createNodeFsFileSource } from '@archora/core/analyzer/sources/nodeFsFileSource';
import { loadArchoraConfigWithDiagnostics, LAYER_ORDER } from '@archora/core';
import { defineTool } from './types.js';
import { rulesInput } from '../format/schema.js';
import { compose, section } from '../format/compact.js';

const DEFAULT_LAYER_RULE =
  `Default layer order (top → foundational): ${LAYER_ORDER.join(' → ')}. ` +
  'A module may import its own layer and any layer to its right; importing leftward is a violation.';

export const rulesTool = defineTool({
  name: 'archora_rules',
  title: 'Architecture rules',
  description:
    'The architecture contracts in force for this project: boundary rules, metric budgets, and ' +
    'layer overrides from .archora.json, plus the default layer ordering when nothing is ' +
    'configured. Call to learn the constraints before deciding where code goes.',
  inputSchema: rulesInput,
  async run(ctx) {
    const source = await createNodeFsFileSource({ rootPath: ctx.root });
    const { config, file, diagnostics } = await loadArchoraConfigWithDiagnostics(source);

    const boundaries = config.contracts?.boundaries ?? [];
    const budgets = config.contracts?.budgets ?? [];
    const overrides = config.layerOverrides ?? {};
    const overrideEntries = Object.entries(overrides);

    const configured = file !== null && (boundaries.length > 0 || budgets.length > 0 || overrideEntries.length > 0);

    const text = compose([
      configured
        ? `Rules from ${file}: ${boundaries.length} boundary, ${budgets.length} budget, ${overrideEntries.length} layer override(s)`
        : 'No project rules configured — default layer rules apply.',
      boundaries.length
        ? section(
            'Boundaries',
            boundaries.map(
              (b) =>
                `${b.name}: ${b.from} ${b.mode === 'must-not' ? 'must NOT import' : 'can only import'} ${b.to}` +
                (b.severity ? ` (${b.severity})` : ''),
            ),
          )
        : null,
      budgets.length
        ? section(
            'Budgets',
            budgets.map((b) => {
              const limits = [
                b.maxFanIn !== undefined ? `fanIn≤${b.maxFanIn}` : null,
                b.maxFanOut !== undefined ? `fanOut≤${b.maxFanOut}` : null,
                b.maxLoc !== undefined ? `loc≤${b.maxLoc}` : null,
                b.maxCycles !== undefined ? `cycles≤${b.maxCycles}` : null,
              ].filter(Boolean);
              return `${b.name}: ${b.module} — ${limits.join(', ')}`;
            }),
          )
        : null,
      overrideEntries.length
        ? section('Layer overrides', overrideEntries.map(([glob, layer]) => `${glob} → ${layer}`))
        : null,
      section('Default layers', [DEFAULT_LAYER_RULE]),
      diagnostics.length
        ? section('Config diagnostics', diagnostics.map((d) => `${d.severity}: ${d.message}`))
        : null,
    ]);

    return {
      text,
      data: {
        configFile: file,
        configured,
        boundaries,
        budgets,
        layerOverrides: overrides,
        layerOrder: LAYER_ORDER,
        diagnostics,
      },
    };
  },
});
