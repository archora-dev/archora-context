import { detectLayer, detectLayerViolations } from '@archora/core';
import type { DependencyEdge, ModuleNode, ScanResult } from '@archora/core/analyzer';
import { defineTool } from './types.js';
import { checkEditInput } from '../format/schema.js';
import { compose, section } from '../format/compact.js';

/** Build outgoing adjacency over resolved, non-type-only edges. */
function buildAdjacency(scan: ScanResult): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const e of scan.edges) {
    if (!e.resolved || e.kind === 'type-only') continue;
    const list = adj.get(e.from);
    if (list) list.push(e.to);
    else adj.set(e.from, [e.to]);
  }
  return adj;
}

/** Shortest path `start`→`goal` over existing edges, or null. */
function findPath(adj: Map<string, string[]>, start: string, goal: string): string[] | null {
  if (start === goal) return [start];
  const queue: string[] = [start];
  const prev = new Map<string, string>();
  const seen = new Set<string>([start]);
  while (queue.length) {
    const node = queue.shift() as string;
    for (const next of adj.get(node) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      prev.set(next, node);
      if (next === goal) {
        const path = [goal];
        let cur = node;
        while (cur !== start) {
          path.unshift(cur);
          cur = prev.get(cur) as string;
        }
        path.unshift(start);
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

function syntheticModule(id: string): ModuleNode {
  return {
    id,
    absPath: '',
    kind: 'unknown',
    language: 'ts',
    loc: 0,
    exports: [],
    isInfra: false,
  };
}

export const checkEditTool = defineTool({
  name: 'archora_check_edit',
  title: 'Check a proposed edit',
  description:
    'Validate a proposed import BEFORE writing it: would `from` importing `to` create a ' +
    'dependency cycle, violate layer boundaries, or leak server code into the client? Runs on a ' +
    'virtual copy of the graph — no files are touched. Call right before adding an import.',
  inputSchema: checkEditInput,
  async run(ctx, args) {
    const scan = await ctx.getScan();
    const { from, to } = args;

    // --- Cycle: does `to` already reach `from`? Then from->to closes a loop. ---
    const adj = buildAdjacency(scan);
    const cyclePath = from === to ? [from] : findPath(adj, to, from);
    const createsCycle = cyclePath !== null;

    // --- Layer boundary: reuse core detection on the single virtual edge. ---
    const known = new Set(scan.modules.map((m) => m.id));
    const extraModules: ModuleNode[] = [];
    if (!known.has(from)) extraModules.push(syntheticModule(from));
    if (!known.has(to) && from !== to) extraModules.push(syntheticModule(to));
    const virtualEdge: DependencyEdge = {
      from,
      to,
      kind: 'static',
      specifier: to,
      resolved: true,
    };
    const layerViolations = detectLayerViolations([...scan.modules, ...extraModules], [virtualEdge]);
    const layerViolation = layerViolations[0] ?? null;

    // --- RSC leak: client importing server-only code. ---
    const fromModule = scan.modules.find((m) => m.id === from);
    const toModule = scan.modules.find((m) => m.id === to);
    const runtimeLeak =
      fromModule?.runtime === 'client' &&
      toModule?.runtime === 'server' &&
      !toModule?.isServerActions;

    const blocking = createsCycle || layerViolation?.severity === 'error' || Boolean(runtimeLeak);
    const verdict: 'ok' | 'warn' | 'block' = blocking
      ? 'block'
      : layerViolation
        ? 'warn'
        : 'ok';

    const headline =
      verdict === 'ok'
        ? `OK — ${from} → ${to} is safe to add`
        : verdict === 'warn'
          ? `WARNING — ${from} → ${to} is allowed but smells`
          : `BLOCK — ${from} → ${to} should not be added`;

    ctx.log.record('archora_check_edit', `${verdict.toUpperCase()} ${from} → ${to}`);

    const text = compose([
      headline,
      createsCycle && cyclePath
        ? section('Creates a cycle', [`${cyclePath.join(' → ')} → ${to}`])
        : null,
      layerViolation
        ? section('Layer boundary', [
            `${layerViolation.fromLayer} → ${layerViolation.toLayer} (${layerViolation.severity}): ` +
              `a "${layerViolation.fromLayer}" module must not import "${layerViolation.toLayer}"`,
          ])
        : null,
      runtimeLeak
        ? section('Runtime leak', [`client module ${from} would import server-only ${to} (rsc-leak)`])
        : null,
      verdict === 'ok' ? section('Layers', [`${detectLayer(from)} → ${detectLayer(to)}`]) : null,
    ]);

    return {
      text,
      data: {
        verdict,
        from,
        to,
        createsCycle,
        cyclePath: cyclePath ?? null,
        layerViolation: layerViolation
          ? {
              fromLayer: layerViolation.fromLayer,
              toLayer: layerViolation.toLayer,
              severity: layerViolation.severity,
            }
          : null,
        runtimeLeak: Boolean(runtimeLeak),
      },
    };
  },
});
