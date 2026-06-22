import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ProjectContext } from '../project/ProjectContext.js';
import type { ArchoraTool } from './types.js';
import { mapTool } from './map.js';
import { whereToPutTool } from './whereToPut.js';
import { impactTool } from './impact.js';
import { checkEditTool } from './checkEdit.js';
import { findExistingTool } from './findExisting.js';
import { rulesTool } from './rules.js';
import { teamRulesTool } from './team/teamRules.js';
import { sessionLogTool } from './team/sessionLog.js';
import { reviewSelfTool } from './team/reviewSelf.js';

/** Read-only tools available without a license (free tier). */
export const readOnlyTools: ArchoraTool[] = [
  mapTool,
  whereToPutTool,
  impactTool,
  checkEditTool,
  findExistingTool,
  rulesTool,
];

/**
 * Team-tier tools. Always registered (so agents discover them and the upgrade
 * funnel works); each gates on a valid license at call time and answers "needs
 * Team" otherwise.
 */
export const teamTools: ArchoraTool[] = [teamRulesTool, sessionLogTool, reviewSelfTool];

export function registerTools(server: McpServer, ctx: ProjectContext): ArchoraTool[] {
  const all = [...readOnlyTools, ...teamTools];
  for (const tool of all) tool.register(server, ctx);
  return all;
}

export type { ArchoraTool } from './types.js';
