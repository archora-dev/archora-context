export interface SessionEvent {
  at: string;
  tool: string;
  summary: string;
}

/**
 * In-memory audit trail for one server session: which tools the agent called
 * and the key outcome of each (e.g. a blocked edit). Read back by the team-tier
 * `archora_session_log` tool. Bounded ring buffer — old events drop off.
 */
export class SessionLog {
  private readonly events: SessionEvent[] = [];

  constructor(private readonly max = 200) {}

  record(tool: string, summary: string): void {
    this.events.push({ at: new Date().toISOString(), tool, summary });
    if (this.events.length > this.max) this.events.shift();
  }

  entries(limit?: number): SessionEvent[] {
    if (limit && limit > 0) return this.events.slice(-limit);
    return [...this.events];
  }

  size(): number {
    return this.events.length;
  }
}
