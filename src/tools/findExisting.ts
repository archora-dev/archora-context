import { search } from '@archora/core';
import { defineTool } from './types.js';
import { findExistingInput } from '../format/schema.js';
import { compose, section } from '../format/compact.js';

export const findExistingTool = defineTool({
  name: 'archora_find_existing',
  title: 'Find existing code',
  description:
    'Search the project for modules, exports, or concepts that already exist, so you reuse them ' +
    'instead of writing a duplicate. Supports `path:`, `export:`, and `kind:` prefixes. Call ' +
    'before adding a new util, component, or store.',
  inputSchema: findExistingInput,
  async run(ctx, args) {
    const scan = await ctx.getScan();
    const results = search(scan, args.query, { limit: 12 });
    ctx.log.record('archora_find_existing', `"${args.query}" → ${results.length} match(es)`);

    if (results.length === 0) {
      return {
        text: `No existing module matches "${args.query}". Safe to create something new.`,
        data: { query: args.query, results: [] },
      };
    }

    const enriched = results.map((r) => {
      const module = scan.modules.find((m) => m.id === r.id);
      return {
        id: r.id,
        kind: module?.kind ?? 'unknown',
        exports: module?.exports ?? [],
        matched: r.matched,
        score: r.score,
      };
    });

    const text = compose([
      `${enriched.length} existing match(es) for "${args.query}" — reuse before creating:`,
      section(
        'Matches',
        enriched.map((r) => {
          const exportsHint = r.exports.length ? ` exports: ${r.exports.slice(0, 4).join(', ')}` : '';
          return `${r.id} [${r.kind}] (${r.matched.join('+')})${exportsHint}`;
        }),
      ),
    ]);

    return { text, data: { query: args.query, results: enriched } };
  },
});
