import { z } from 'zod';

/** Input shapes (zod raw shapes) for the read-only MCP tools. */

export const mapInput = {
  depth: z
    .enum(['summary', 'full'])
    .optional()
    .describe('summary = headline counts (default); full = include named cycles and hot zones'),
};

export const whereToPutInput = {
  description: z.string().min(1).describe('What the new code does, in a few words'),
  kind: z
    .enum(['component', 'util', 'store', 'api', 'feature', 'model', 'service'])
    .optional()
    .describe('Optional hint about the kind of code being added'),
};

export const impactInput = {
  path: z
    .string()
    .min(1)
    .describe('Module path or id to assess (e.g. "src/features/auth/login.ts")'),
};

export const checkEditInput = {
  from: z.string().min(1).describe('Module that would do the importing'),
  to: z.string().min(1).describe('Module that would be imported'),
  kind: z
    .enum(['import', 'create'])
    .default('import')
    .describe('"import" = add an edge between existing modules; "create" = `to` is a new file'),
};

export const findExistingInput = {
  query: z
    .string()
    .min(1)
    .describe('What to look for — name, export, or concept. Supports path:/export:/kind: prefixes'),
};

export const rulesInput = {};

export const teamRulesInput = {
  file: z
    .string()
    .optional()
    .describe('Path to the team rules file (default: .archora.team.json or $ARCHORA_CONTEXT_TEAM_RULES)'),
};

export const sessionLogInput = {
  limit: z.number().int().positive().optional().describe('Return only the last N events'),
};

export const reviewSelfInput = {
  changedFiles: z
    .array(z.string())
    .optional()
    .describe('Restrict the review to risks touching these module paths (e.g. your PR diff)'),
  baseline: z
    .string()
    .optional()
    .describe('Path to a baseline scan JSON (from `archora-context baseline`) to review this branch against'),
};
