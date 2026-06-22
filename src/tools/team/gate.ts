import { checkTeamAccess } from '../../license/gate.js';
import type { ProjectContext } from '../../project/ProjectContext.js';
import type { ToolResult } from '../types.js';

/**
 * Wrap a team-tier handler so it checks the license first. Without an active
 * license it returns a "needs Team" result instead of throwing — the MCP server
 * stays up and the agent learns the tool exists (upgrade funnel).
 */
export function withTeamGate<Args>(
  run: (ctx: ProjectContext, args: Args) => Promise<ToolResult>,
): (ctx: ProjectContext, args: Args) => Promise<ToolResult> {
  return async (ctx, args) => {
    const gate = await checkTeamAccess();
    if (!gate.allowed) {
      return {
        text: gate.message,
        data: { needsLicense: true, status: gate.status },
      };
    }
    return run(ctx, args);
  };
}
