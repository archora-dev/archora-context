import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createNodeFsFileSource } from '@archora/core/analyzer/sources/nodeFsFileSource';
import { compileGlob, loadArchoraConfig } from '@archora/core';
import type { ScanResult } from '@archora/core/analyzer';
import { defineTool } from '../types.js';
import { withTeamGate } from './gate.js';
import { teamRulesInput } from '../../format/schema.js';
import { compose, list, section } from '../../format/compact.js';

interface BoundaryRule {
  name: string;
  from: string;
  mode: 'must-not' | 'can-only';
  to: string;
  except?: string[];
  severity?: 'error' | 'warning';
}

interface BudgetRule {
  name: string;
  module: string;
  maxFanIn?: number;
  maxFanOut?: number;
  maxLoc?: number;
  severity?: 'error' | 'warning';
}

interface TeamRulesFile {
  contracts?: { boundaries?: BoundaryRule[]; budgets?: BudgetRule[] };
  layerOverrides?: Record<string, string>;
}

interface TeamViolation {
  rule: string;
  severity: 'error' | 'warning';
  detail: string;
}

const DEFAULT_TEAM_FILE = '.archora.team.json';

function resolveTeamFile(root: string, override: string | undefined): string {
  if (override) return path.resolve(root, override);
  if (process.env.ARCHORA_CONTEXT_TEAM_RULES) return path.resolve(process.env.ARCHORA_CONTEXT_TEAM_RULES);
  return path.join(root, DEFAULT_TEAM_FILE);
}

async function readTeamFile(file: string): Promise<TeamRulesFile | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as TeamRulesFile;
  } catch {
    return null;
  }
}

/**
 * Enforce team boundary rules against the live graph. Only `must-not` rules are
 * auto-checked (the unambiguous case); `can-only` is reported as declared. This
 * is the team value: rules apply even when a developer's local .archora.json
 * does not include them.
 */
function evaluateBoundaries(scan: ScanResult, boundaries: BoundaryRule[]): TeamViolation[] {
  const out: TeamViolation[] = [];
  for (const rule of boundaries) {
    if (rule.mode !== 'must-not') continue;
    const fromRe = compileGlob(rule.from);
    const toRe = compileGlob(rule.to);
    const exceptRes = (rule.except ?? []).map((g) => compileGlob(g));
    const severity = rule.severity ?? 'error';
    for (const e of scan.edges) {
      if (!e.resolved || e.kind === 'type-only' || e.from === e.to) continue;
      if (!fromRe.test(e.from) || !toRe.test(e.to)) continue;
      if (exceptRes.some((re) => re.test(e.to))) continue;
      out.push({ rule: rule.name, severity, detail: `${e.from} → ${e.to}` });
    }
  }
  return out;
}

function evaluateBudgets(scan: ScanResult, budgets: BudgetRule[]): TeamViolation[] {
  const out: TeamViolation[] = [];
  for (const rule of budgets) {
    const re = compileGlob(rule.module);
    const severity = rule.severity ?? 'error';
    for (const m of scan.modules) {
      if (!re.test(m.id)) continue;
      const metric = scan.metrics[m.id];
      const checks: Array<[boolean, string]> = [
        [rule.maxFanIn !== undefined && (metric?.fanIn ?? 0) > rule.maxFanIn, `fanIn ${metric?.fanIn} > ${rule.maxFanIn}`],
        [rule.maxFanOut !== undefined && (metric?.fanOut ?? 0) > rule.maxFanOut, `fanOut ${metric?.fanOut} > ${rule.maxFanOut}`],
        [rule.maxLoc !== undefined && m.loc > rule.maxLoc, `loc ${m.loc} > ${rule.maxLoc}`],
      ];
      for (const [tripped, label] of checks) {
        if (tripped) out.push({ rule: rule.name, severity, detail: `${m.id}: ${label}` });
      }
    }
  }
  return out;
}

export const teamRulesTool = defineTool({
  name: 'archora_team_rules',
  title: 'Team rules (Team)',
  description:
    "Shared team architecture rules enforced against the live graph, on top of each developer's " +
    'local .archora.json. Reports actual violations of team boundary (must-not) and budget rules ' +
    '— even rules the local config does not include — plus which team rules to adopt locally. Team tier.',
  inputSchema: teamRulesInput,
  run: withTeamGate(async (ctx, args) => {
    const teamFile = resolveTeamFile(ctx.root, args.file);
    const team = await readTeamFile(teamFile);

    if (!team) {
      return {
        text:
          `No team rules file found at ${teamFile}.\n` +
          'Create one (same shape as .archora.json: contracts.boundaries / contracts.budgets / ' +
          'layerOverrides) and commit it so the whole team shares one enforced ruleset.',
        data: { teamFile, found: false },
      };
    }

    const source = await createNodeFsFileSource({ rootPath: ctx.root });
    const local = await loadArchoraConfig(source);
    const scan = await ctx.getScan();

    const boundaries = team.contracts?.boundaries ?? [];
    const budgets = team.contracts?.budgets ?? [];
    const localBoundaryNames = new Set((local.contracts?.boundaries ?? []).map((b) => b.name));
    const localBudgetNames = new Set((local.contracts?.budgets ?? []).map((b) => b.name));
    const missing = [
      ...boundaries.filter((b) => !localBoundaryNames.has(b.name)).map((b) => `boundary: ${b.name}`),
      ...budgets.filter((b) => !localBudgetNames.has(b.name)).map((b) => `budget: ${b.name}`),
    ];

    const violations = [...evaluateBoundaries(scan, boundaries), ...evaluateBudgets(scan, budgets)];
    const errors = violations.filter((v) => v.severity === 'error').length;
    const declaredCanOnly = boundaries.filter((b) => b.mode === 'can-only').length;

    ctx.log.record('archora_team_rules', `${violations.length} violation(s), ${errors} error`);

    const text = compose([
      `Team rules from ${path.relative(ctx.root, teamFile) || teamFile}: ` +
        `${boundaries.length} boundary, ${budgets.length} budget` +
        (declaredCanOnly ? ` (${declaredCanOnly} can-only declared, not auto-checked)` : ''),
      violations.length
        ? section(
            `Team rule violations (${violations.length}, ${errors} error)`,
            violations.slice(0, 12).map((v) => `[${v.severity}] ${v.rule}: ${v.detail}`),
          )
        : 'No team rule violations in the current graph.',
      missing.length
        ? section('Not in your local .archora.json (adopt these)', [list(missing, 10, (m) => m)])
        : 'Local config already covers every team rule.',
    ]);

    return {
      text,
      data: {
        teamFile,
        found: true,
        boundaries,
        budgets,
        layerOverrides: team.layerOverrides ?? {},
        violations,
        violationCount: violations.length,
        errorCount: errors,
        missingLocally: missing,
        canOnlyDeclared: declaredCanOnly,
      },
    };
  }),
});
