import { detectLayer, type Layer } from '@archora/core';
import type { ModuleNode, ScanResult } from '@archora/core/analyzer';

/**
 * Output helpers that keep every tool response within an agent's token budget:
 * short human text up top, the full data goes into `structuredContent`.
 */

/** Render the first `max` items, collapsing the tail into "(+N more)". */
export function list<T>(items: readonly T[], max: number, render: (item: T) => string): string {
  if (items.length === 0) return '—';
  const shown = items.slice(0, max).map(render);
  const rest = items.length - max;
  return rest > 0 ? `${shown.join(', ')} (+${rest} more)` : shown.join(', ');
}

/** Join non-empty lines into a section with a heading. */
export function section(title: string, lines: Array<string | null | undefined>): string {
  const body = lines.filter((l): l is string => Boolean(l && l.trim()));
  if (body.length === 0) return '';
  return `${title}\n${body.map((l) => `  ${l}`).join('\n')}`;
}

/** Stitch sections, dropping empties, with blank lines between. */
export function compose(parts: Array<string | null | undefined>): string {
  return parts.filter((p): p is string => Boolean(p && p.trim())).join('\n\n');
}

export interface LayerCount {
  layer: Layer;
  modules: number;
}

/** Count modules per layer, ordered by descending count. */
export function countByLayer(modules: readonly ModuleNode[]): LayerCount[] {
  const counts = new Map<Layer, number>();
  for (const m of modules) {
    const layer = detectLayer(m.id);
    counts.set(layer, (counts.get(layer) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([layer, count]) => ({ layer, modules: count }))
    .sort((a, b) => b.modules - a.modules);
}

export interface CycleSummary {
  direct: number;
  indirect: number;
  total: number;
}

export function summarizeCycles(scan: ScanResult): CycleSummary {
  let direct = 0;
  let indirect = 0;
  for (const c of scan.cycles) {
    if (c.severity === 'direct') direct += 1;
    else indirect += 1;
  }
  return { direct, indirect, total: scan.cycles.length };
}

/** Short label for a module: id plus its kind. */
export function moduleLabel(scan: ScanResult, id: string): string {
  const m = scan.modules.find((x) => x.id === id);
  return m ? `${id} [${m.kind}]` : id;
}
