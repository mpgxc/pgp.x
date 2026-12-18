import { describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { base64ToBytes, decodeCanonical, parseAuthEnvelope } from '../src';
import { inspectPublicKey, verifyDetachedSignature } from '../src/openpgp';

const dir = join(import.meta.dir, '..', 'test-vectors');
const vectors = await Bun.file(join(dir, 'vectors.json')).json();
const publicKey = await Bun.file(join(dir, 'alice.pub.asc')).text();
const payloadFile = join(dir, vectors.authEnvelope.payloadFile);
const signatureFile = join(dir, vectors.authEnvelope.signatureFile);
const payload = new Uint8Array(await Bun.file(payloadFile).arrayBuffer());
const signature = await Bun.file(signatureFile).text();

describe('vetores de teste', () => {
  test('payload em disco é idêntico ao base64 registrado e canônico', () => {
    expect(payload).toEqual(base64ToBytes(vectors.authEnvelope.payloadBase64));
    expect(parseAuthEnvelope(decodeCanonical(payload)).key_fingerprint).toBe(vectors.fingerprint);
  });

  test('OpenPGP.js verifica o vetor', async () => {
    expect((await inspectPublicKey(publicKey)).fingerprint).toBe(vectors.fingerprint);
    await expect(verifyDetachedSignature(payload, signature, publicKey)).resolves.toBeDefined();
  });

  // Verificação independente fora da plataforma (§8.3). Obrigatória na CI.
  const gpg = Bun.which('gpg');
  test.skipIf(!gpg && !process.env.CI)('GnuPG verifica o vetor de forma independente', () => {
    const home = mkdtempSync(join(tmpdir(), 'opensocial-gpg-'));
    try {
      const run = (...args: string[]) => Bun.spawnSync([gpg ?? 'gpg', '--homedir', home, '--batch', ...args]);
      expect(run('--import', join(dir, 'alice.pub.asc')).exitCode).toBe(0);
      const verify = run('--status-fd', '1', '--verify', signatureFile, payloadFile);
      expect(verify.stdout.toString()).toContain(`VALIDSIG ${vectors.fingerprint.toUpperCase()}`);
      expect(verify.exitCode).toBe(0);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
