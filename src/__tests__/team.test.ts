import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { activateLicenseKey } from '../license/gate.js';
import { ProjectContext } from '../project/ProjectContext.js';
import { reviewSelfTool } from '../tools/team/reviewSelf.js';
import { sessionLogTool } from '../tools/team/sessionLog.js';
import { teamRulesTool } from '../tools/team/teamRules.js';
import { findExistingTool } from '../tools/findExisting.js';
import { runBaseline } from '../baseline.js';
import { sampleContext, SAMPLE_ROOT } from './helpers.js';

const PREFIX = 'ARCHORA-CONTEXT-';
const DAY = 24 * 60 * 60 * 1000;

function b64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function issuedKeyAndPublicJwk(): Promise<{ key: string; publicJwk: string }> {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const publicJwk = JSON.stringify(await webcrypto.subtle.exportKey('jwk', pair.publicKey));
  const payload = {
    licenseId: 'lic_test',
    customer: 'Team Test',
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 365 * DAY).toISOString(),
    plan: 'team',
  };
  const seg = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await webcrypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    pair.privateKey,
    new TextEncoder().encode(seg),
  );
  return { key: `${PREFIX}${seg}.${b64url(new Uint8Array(sig))}`, publicJwk };
}

describe('team tools — unlicensed', () => {
  let dir: string;
  let ctx: ProjectContext;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'archora-team-'));
    // No license file present -> "missing" -> gate denies.
    process.env.ARCHORA_CONTEXT_LICENSE_FILE = path.join(dir, 'license.json');
    ctx = sampleContext();
  });

  afterEach(async () => {
    delete process.env.ARCHORA_CONTEXT_LICENSE_FILE;
    await ctx.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  test('answer "needs Team" instead of running', async () => {
    for (const tool of [reviewSelfTool, sessionLogTool, teamRulesTool]) {
      const { data, text } = await tool.invoke(ctx, {});
      expect(data.needsLicense).toBe(true);
      expect(text).toContain('Team');
    }
  });
});

describe('team tools — licensed', () => {
  let dir: string;
  let ctx: ProjectContext;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'archora-team-ok-'));
    process.env.ARCHORA_CONTEXT_LICENSE_FILE = path.join(dir, 'license.json');
    const { key, publicJwk } = await issuedKeyAndPublicJwk();
    process.env.ARCHORA_CONTEXT_LICENSE_PUBLIC_KEY_JWK = publicJwk;
    const activation = await activateLicenseKey(key);
    expect(activation.status).toBe('active');
    ctx = sampleContext();
  });

  afterAll(async () => {
    delete process.env.ARCHORA_CONTEXT_LICENSE_FILE;
    delete process.env.ARCHORA_CONTEXT_LICENSE_PUBLIC_KEY_JWK;
    await ctx.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  test('review_self returns a risk score', async () => {
    const { data } = await reviewSelfTool.invoke(ctx, {});
    expect(data.needsLicense).toBeUndefined();
    expect(typeof data.score).toBe('number');
    expect(['low', 'medium', 'high', 'critical']).toContain(data.level);
  });

  test('session_log reports recorded free-tool activity', async () => {
    await findExistingTool.invoke(ctx, { query: 'user' });
    const { data } = await sessionLogTool.invoke(ctx, {});
    const events = data.events as Array<{ tool: string }>;
    expect(data.count as number).toBeGreaterThan(0);
    expect(events.some((e) => e.tool === 'archora_find_existing')).toBe(true);
  });

  test('team_rules enforces a must-not boundary against the graph', async () => {
    const teamFile = path.join(dir, 'team.json');
    await fs.writeFile(
      teamFile,
      JSON.stringify({
        contracts: {
          boundaries: [
            { name: 'no-app-to-features', from: 'src/app/**', mode: 'must-not', to: 'src/features/**' },
          ],
          budgets: [{ name: 'thin-shared', module: 'src/shared/**', maxFanOut: 0 }],
        },
      }),
      'utf8',
    );
    const { data } = await teamRulesTool.invoke(ctx, { file: teamFile });
    expect(data.found).toBe(true);
    expect(data.violationCount as number).toBeGreaterThan(0);
    const violations = data.violations as Array<{ rule: string }>;
    expect(violations.some((v) => v.rule === 'no-app-to-features')).toBe(true);
    const missing = data.missingLocally as string[];
    expect(missing).toContain('boundary: no-app-to-features');
  });

  test('review_self diffs against a baseline snapshot', async () => {
    const baselineFile = path.join(dir, 'baseline.json');
    await runBaseline({ root: SAMPLE_ROOT, out: baselineFile });
    const { data } = await reviewSelfTool.invoke(ctx, { baseline: baselineFile });
    expect(data.needsLicense).toBeUndefined();
    expect(data.baseline).not.toBeNull();
  });
});
