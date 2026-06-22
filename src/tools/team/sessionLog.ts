import { defineTool } from '../types.js';
import { withTeamGate } from './gate.js';
import { sessionLogInput } from '../../format/schema.js';
import { compose, section } from '../../format/compact.js';

export const sessionLogTool = defineTool({
  name: 'archora_session_log',
  title: 'Session audit log (Team)',
  description:
    'Audit trail of what the agent did this session: every architecture tool call and its outcome ' +
    '(edits checked and blocked, where code was routed, impact lookups). For team review and ' +
    'proof of guardrails. Team tier.',
  inputSchema: sessionLogInput,
  run: withTeamGate(async (ctx, args) => {
    const events = ctx.log.entries(args.limit);

    if (events.length === 0) {
      return {
        text: 'No architecture tool activity recorded yet this session.',
        data: { count: 0, events: [] },
      };
    }

    const counts = new Map<string, number>();
    for (const e of events) counts.set(e.tool, (counts.get(e.tool) ?? 0) + 1);
    const breakdown = [...counts.entries()].map(([tool, n]) => `${tool}: ${n}`).join(', ');

    const text = compose([
      `${events.length} event(s) this session — ${breakdown}`,
      section(
        'Timeline',
        events.map((e) => `${e.at.slice(11, 19)} ${e.tool} — ${e.summary}`),
      ),
    ]);

    return { text, data: { count: events.length, events } };
  }),
});
