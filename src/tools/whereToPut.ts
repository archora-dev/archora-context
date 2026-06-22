import { detectLayer, LAYER_ORDER, search, type Layer } from '@archora/core';
import { defineTool } from './types.js';
import { whereToPutInput } from '../format/schema.js';
import { compose, list, section } from '../format/compact.js';

type Kind = 'component' | 'util' | 'store' | 'api' | 'feature' | 'model' | 'service';

const KIND_LAYER: Record<Kind, Layer> = {
  component: 'features',
  util: 'shared',
  store: 'features',
  api: 'shared',
  service: 'shared',
  model: 'entities',
  feature: 'features',
};

// Description keywords that pull a generic "component" down to the shared layer.
const SHARED_HINTS = /\b(button|input|modal|dialog|icon|generic|reusable|ui kit|design system|primitive)\b/i;

function suggestLayer(kind: Kind | undefined, description: string): Layer {
  if (kind === 'component' && SHARED_HINTS.test(description)) return 'shared';
  if (kind) return KIND_LAYER[kind];
  if (SHARED_HINTS.test(description)) return 'shared';
  if (/\b(page|route|screen)\b/i.test(description)) return 'pages';
  if (/\b(entity|model|domain)\b/i.test(description)) return 'entities';
  return 'features';
}

/** Layers a given layer is allowed to import: itself + everything more foundational. */
function allowedImports(layer: Layer): Layer[] {
  const idx = LAYER_ORDER.indexOf(layer);
  if (idx < 0) return [];
  return LAYER_ORDER.slice(idx);
}

export const whereToPutTool = defineTool({
  name: 'archora_where_to_put',
  title: 'Where to put code',
  description:
    'Recommend which layer and folder new code belongs in, backed by where similar code already ' +
    'lives in this project, plus the import rules for that layer. Call before creating a file.',
  inputSchema: whereToPutInput,
  async run(ctx, args) {
    const scan = await ctx.getScan();

    const heuristicLayer = suggestLayer(args.kind, args.description);

    // Evidence: where do similar modules actually live?
    const neighbors = search(scan, args.description, { limit: 8 });
    const neighborLayers = new Map<Layer, number>();
    for (const n of neighbors) {
      const layer = detectLayer(n.id);
      if (layer === 'unknown') continue;
      neighborLayers.set(layer, (neighborLayers.get(layer) ?? 0) + 1);
    }
    const dominant = [...neighborLayers.entries()].sort((a, b) => b[1] - a[1])[0];

    // Trust strong evidence over the heuristic.
    const recommended: Layer = dominant && dominant[1] >= 2 ? dominant[0] : heuristicLayer;
    const basis = dominant && dominant[1] >= 2 ? 'existing neighbours' : 'kind/description heuristic';

    const folder = `src/${recommended}/`;
    const allowed = allowedImports(recommended).filter((l) => l !== recommended);

    ctx.log.record('archora_where_to_put', `"${args.description}" → ${recommended}`);

    const neighborList = neighbors.map((n) => `${n.id} [${detectLayer(n.id)}]`);

    const text = compose([
      `Put it in "${recommended}" — ${folder} (basis: ${basis})`,
      neighborList.length
        ? section('Similar code already here', [list(neighborList, 8, (n) => n)])
        : section('Similar code', ['none found — this looks new']),
      section('Import rules for this layer', [
        allowed.length ? `${recommended} may import: ${allowed.join(', ')}` : `${recommended} is the most foundational layer`,
        `must NOT import: ${LAYER_ORDER.slice(0, LAYER_ORDER.indexOf(recommended)).join(', ') || '(nothing above it)'}`,
      ]),
    ]);

    return {
      text,
      data: {
        recommendedLayer: recommended,
        folder,
        basis,
        neighbours: neighbors.map((n) => ({ id: n.id, layer: detectLayer(n.id), score: n.score })),
        mayImport: allowed,
        mustNotImport: LAYER_ORDER.slice(0, LAYER_ORDER.indexOf(recommended)),
      },
    };
  },
});
