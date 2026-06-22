import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  activateLicenseKey,
  checkTeamAccess,
  getStoredLicenseStatus,
  validateLicenseKey,
} from '../license/gate.js';

const PREFIX = 'ARCHORA-CONTEXT-';
const DAY = 24 * 60 * 60 * 1000;

function b64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function makePair(): Promise<{ priv: webcrypto.CryptoKey; publicJwk: webcrypto.JsonWebKey }> {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  return { priv: pair.privateKey, publicJwk: await webcrypto.subtle.exportKey('jwk', pair.publicKey) };
}

async function issue(
  priv: webcrypto.CryptoKey,
  opts: { plan?: string; issuedAt?: Date; expiresAt?: Date; customer?: string } = {},
): Promise<string> {
  const issuedAt = opts.issuedAt ?? new Date();
  const expiresAt = opts.expiresAt ?? new Date(issuedAt.getTime() + 365 * DAY);
  const payload = {
    licenseId: 'lic_test',
    customer: opts.customer ?? 'Test Co',
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    plan: opts.plan ?? 'team',
  };
  const seg = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await webcrypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    priv,
    new TextEncoder().encode(seg),
  );
  return `${PREFIX}${seg}.${b64url(new Uint8Array(sig))}`;
}

describe('validateLicenseKey (crypto loop)', () => {
  test('accepts a valid signed key', async () => {
    const { priv, publicJwk } = await makePair();
    const key = await issue(priv);
    const res = await validateLicenseKey(key, { publicKey: publicJwk });
    expect(res.status).toBe('active');
    expect(res.payload?.customer).toBe('Test Co');
    expect(res.payload?.plan).toBe('team');
  });

  test('rejects an expired key', async () => {
    const { priv, publicJwk } = await makePair();
    const key = await issue(priv, {
      issuedAt: new Date(Date.now() - 400 * DAY),
      expiresAt: new Date(Date.now() - 10 * DAY),
    });
    const res = await validateLicenseKey(key, { publicKey: publicJwk });
    expect(res.status).toBe('expired');
  });

  test('rejects a key signed by a different private key', async () => {
    const { priv } = await makePair();
    const { publicJwk: otherPub } = await makePair();
    const key = await issue(priv);
    const res = await validateLicenseKey(key, { publicKey: otherPub });
    expect(res.status).toBe('invalid');
  });

  test('rejects a tampered payload', async () => {
    const { priv, publicJwk } = await makePair();
    const key = await issue(priv);
    const [head, sig] = key.slice(PREFIX.length).split('.');
    const tampered = `${PREFIX}${head}x.${sig}`;
    const res = await validateLicenseKey(tampered, { publicKey: publicJwk });
    expect(res.status).toBe('invalid');
  });

  test('rejects a foreign prefix', async () => {
    const { publicJwk } = await makePair();
    const res = await validateLicenseKey('ARCHORA-FORGE-abc.def', { publicKey: publicJwk });
    expect(res.status).toBe('invalid');
  });
});

describe('activation + team gate', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'archora-lic-'));
    process.env.ARCHORA_CONTEXT_LICENSE_FILE = path.join(dir, 'license.json');
  });

  afterEach(async () => {
    delete process.env.ARCHORA_CONTEXT_LICENSE_FILE;
    delete process.env.ARCHORA_CONTEXT_LICENSE_PUBLIC_KEY_JWK;
    await fs.rm(dir, { recursive: true, force: true });
  });

  test('blocks team tools until a valid key is activated', async () => {
    const { priv, publicJwk } = await makePair();
    process.env.ARCHORA_CONTEXT_LICENSE_PUBLIC_KEY_JWK = JSON.stringify(publicJwk);

    const before = await checkTeamAccess();
    expect(before.allowed).toBe(false);
    expect(before.status).toBe('missing');
    expect(before.message).toContain('Team-tier');

    const activation = await activateLicenseKey(await issue(priv, { plan: 'organization' }));
    expect(activation.status).toBe('active');

    const after = await checkTeamAccess();
    expect(after.allowed).toBe(true);
    expect(after.plan).toBe('organization');

    const stored = await getStoredLicenseStatus();
    expect(stored.status).toBe('active');
  });

  test('does not store an invalid key', async () => {
    const { publicJwk } = await makePair();
    process.env.ARCHORA_CONTEXT_LICENSE_PUBLIC_KEY_JWK = JSON.stringify(publicJwk);
    const activation = await activateLicenseKey('ARCHORA-CONTEXT-bogus.bogus');
    expect(activation.status).toBe('invalid');
    const stored = await getStoredLicenseStatus();
    expect(stored.status).toBe('missing');
  });
});
