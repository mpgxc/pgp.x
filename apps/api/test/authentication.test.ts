import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import { buildAuthEnvelope, bytesToBase64, utf8Encode } from '@opensocial/protocol';
import { createApp } from '../src/app';
import { PENDING_ACCOUNT_TTL_MS } from '../src/modules/accounts/policy';
import { CHALLENGE_TTL_MS } from '../src/modules/authentication/service';
import {
  TestClient,
  TestClock,
  createIdentity,
  resetDatabase,
  setupDatabase,
  signChallenge,
  signPayload,
  testConfig,
} from './helpers';

let db: SQL;
let clock: TestClock;
let client: TestClient;
let alice: Awaited<ReturnType<typeof createIdentity>>;
let bob: Awaited<ReturnType<typeof createIdentity>>;

beforeAll(async () => {
  db = await setupDatabase();
  [alice, bob] = await Promise.all([createIdentity('alice'), createIdentity('bob')]);
});
afterAll(() => db.close());
beforeEach(async () => {
  await resetDatabase(db);
  clock = new TestClock();
  client = new TestClient(createApp({ db, config: testConfig(), clock: clock.now }));
});

async function register(identity = alice, http = client) {
  return http.post('/v1/accounts', { nickname: identity.nickname, publicKey: identity.publicKey });
}

async function registerAndActivate(identity = alice, http = client) {
  const created = await register(identity, http);
  expect(created.status).toBe(201);
  const verified = await http.post('/v1/auth/verify', await signChallenge(created.body.challenge, identity.privateKey));
  expect(verified.status).toBe(200);
  return verified;
}

describe('cadastro', () => {
  test('registra conta e chave pendentes e devolve challenge de ativação', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.account).toMatchObject({ nickname: 'alice', status: 'pending' });
    expect(res.body.key).toMatchObject({ status: 'pending', algorithm: 'eddsaLegacy/ed25519Legacy' });
    expect(res.body.challenge.keyFingerprint).toBe(res.body.key.fingerprint);
    expect(res.body.challenge.nonce).toHaveLength(43);

    // Conta pendente não é pública.
    expect((await client.get('/v1/accounts/alice')).status).toBe(404);
  });

  test('ativa a conta ao verificar a assinatura do challenge e cria sessão', async () => {
    const res = await registerAndActivate();
    expect(res.body.account.status).toBe('active');
    expect(res.body.key.status).toBe('active');

    const setCookie = res.headers.getSetCookie().join(';');
    expect(setCookie).toContain('os_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');

    const session = await client.get('/v1/auth/session');
    expect(session.status).toBe(200);
    expect(session.body.account.nickname).toBe('alice');

    const [event] = await db`SELECT event_type, signed_event, signature FROM key_events WHERE event_type = 'activated'`;
    expect(event.signature).toContain('BEGIN PGP SIGNATURE');
    expect(new TextDecoder().decode(event.signed_event)).toContain('"type":"opensocial.auth"');
  });

  test('perfil público e chaves ficam disponíveis após ativação', async () => {
    await registerAndActivate();
    const profile = await client.get('/v1/accounts/ALICE');
    expect(profile.status).toBe(200);
    expect(profile.body.activeKey.fingerprint).toMatch(/^[0-9a-f]{40}$/);

    const keys = await client.get('/v1/accounts/alice/keys');
    expect(keys.body.keys).toHaveLength(1);
    expect(keys.body.keys[0].publicKey).toContain('BEGIN PGP PUBLIC KEY BLOCK');
  });

  test('rejeita nickname em uso e chave já registrada', async () => {
    await registerAndActivate();
    expect((await register({ ...bob, nickname: 'alice' })).body.error.code).toBe('nickname_taken');
    const reused = await register({ ...alice, nickname: 'alice2' });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe('key_already_registered');
  });

  test('rejeita envio de chave privada', async () => {
    const res = await client.post('/v1/accounts', { nickname: 'alice', publicKey: alice.privateKey.armor() });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('key_private_material');
  });

  test.each(['ab', '1alice', 'a-b-c', 'x'.repeat(21)])('rejeita nickname inválido %p', async (nickname) => {
    const res = await client.post('/v1/accounts', { nickname, publicKey: alice.publicKey });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_nickname');
  });

  test('cadastro pendente expira e libera nickname e chave', async () => {
    expect((await register()).status).toBe(201);
    expect((await register()).status).toBe(409);
    clock.advance(PENDING_ACCOUNT_TTL_MS + 1);
    expect((await register()).status).toBe(201);
  });
});

describe('login por challenge-response', () => {
  test('login completo com conta ativa', async () => {
    await registerAndActivate();
    await client.post('/v1/auth/logout');

    const challenge = await client.post('/v1/auth/challenges', { nickname: '@Alice' });
    expect(challenge.status).toBe(201);
    const verified = await client.post('/v1/auth/verify', await signChallenge(challenge.body, alice.privateKey));
    expect(verified.status).toBe(200);
    expect((await client.get('/v1/auth/session')).status).toBe(200);
  });

  test('replay: o mesmo envelope assinado não funciona duas vezes', async () => {
    await registerAndActivate();
    const challenge = await client.post('/v1/auth/challenges', { nickname: 'alice' });
    const signed = await signChallenge(challenge.body, alice.privateKey);
    expect((await client.post('/v1/auth/verify', signed)).status).toBe(200);
    const replay = await client.post('/v1/auth/verify', signed);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('challenge_invalid');
  });

  test('replay concorrente: apenas uma requisição consome o challenge', async () => {
    await registerAndActivate();
    const challenge = await client.post('/v1/auth/challenges', { nickname: 'alice' });
    const signed = await signChallenge(challenge.body, alice.privateKey);
    const results = await Promise.all(Array.from({ length: 5 }, () => client.post('/v1/auth/verify', signed)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  });

  test('challenge expirado é rejeitado', async () => {
    await registerAndActivate();
    const challenge = await client.post('/v1/auth/challenges', { nickname: 'alice' });
    clock.advance(CHALLENGE_TTL_MS + 1);
    const res = await client.post('/v1/auth/verify', await signChallenge(challenge.body, alice.privateKey));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('challenge_expired');
  });

  test('assinatura de outra chave é rejeitada e o challenge é consumido', async () => {
    await registerAndActivate();
    const challenge = await client.post('/v1/auth/challenges', { nickname: 'alice' });
    const forged = await client.post('/v1/auth/verify', await signChallenge(challenge.body, bob.privateKey));
    expect(forged.status).toBe(401);
    expect(forged.body.error.code).toBe('signature_invalid');
    const retry = await client.post('/v1/auth/verify', await signChallenge(challenge.body, alice.privateKey));
    expect(retry.body.error.code).toBe('challenge_invalid');
  });

  test('envelope adulterado (nickname de outra conta) é rejeitado', async () => {
    await registerAndActivate();
    await registerAndActivate(bob, new TestClient(createApp({ db, config: testConfig(), clock: clock.now })));
    const challenge = await client.post('/v1/auth/challenges', { nickname: 'alice' });
    const signed = await signChallenge({ ...challenge.body, nickname: 'bob' }, bob.privateKey);
    const res = await client.post('/v1/auth/verify', signed);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('challenge_invalid');
  });

  test('assinatura de outro domínio (cross-protocol) é rejeitada', async () => {
    await registerAndActivate();
    const challenge = await client.post('/v1/auth/challenges', { nickname: 'alice' });
    const payload = utf8Encode(
      JSON.stringify({ ...buildAuthEnvelope(challenge.body), type: 'opensocial.post' }, Object.keys(buildAuthEnvelope(challenge.body)).sort()),
    );
    const res = await client.post('/v1/auth/verify', {
      payload: bytesToBase64(payload),
      signature: await signPayload(payload, alice.privateKey),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('envelope_invalid');
  });

  test('payload não canônico é rejeitado', async () => {
    await registerAndActivate();
    const challenge = await client.post('/v1/auth/challenges', { nickname: 'alice' });
    const payload = utf8Encode(JSON.stringify(buildAuthEnvelope(challenge.body), null, 2));
    const res = await client.post('/v1/auth/verify', {
      payload: bytesToBase64(payload),
      signature: await signPayload(payload, alice.privateKey),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('payload_not_canonical');
  });

  test('conta inexistente', async () => {
    const res = await client.post('/v1/auth/challenges', { nickname: 'ghost' });
    expect(res.status).toBe(404);
  });
});

describe('sessão', () => {
  test('sem cookie retorna 401', async () => {
    const res = await client.get('/v1/auth/session');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthenticated');
  });

  test('logout revoga a sessão no servidor', async () => {
    await registerAndActivate();
    const [{ count: before }] = await db`SELECT count(*)::int FROM sessions WHERE revoked_at IS NULL`;
    expect(before).toBe(1);
    expect((await client.post('/v1/auth/logout')).status).toBe(204);
    expect((await client.get('/v1/auth/session')).status).toBe(401);
    const [{ count: after }] = await db`SELECT count(*)::int FROM sessions WHERE revoked_at IS NULL`;
    expect(after).toBe(0);
  });

  test('token nunca é persistido em claro', async () => {
    const res = await registerAndActivate();
    const token = res.headers.getSetCookie()[0]!.split(';')[0]!.split('=')[1]!;
    const rows = await db`SELECT token_hash FROM sessions`;
    expect(Buffer.from(rows[0].token_hash).toString('base64url')).not.toBe(token);
    expect(rows[0].token_hash.length).toBe(32);
  });
});

describe('segurança HTTP', () => {
  test('bloqueia escrita de origem não permitida (CSRF)', async () => {
    const evil = await client.post('/v1/auth/challenges', { nickname: 'alice' }, { origin: 'https://evil.example' });
    expect(evil.status).toBe(403);
    const crossSite = await client.post('/v1/auth/challenges', { nickname: 'alice' }, { 'sec-fetch-site': 'cross-site' });
    expect(crossSite.status).toBe(403);
  });

  test('responde com cabeçalhos de segurança, inclusive em erros', async () => {
    const res = await client.get('/v1/accounts/ghost');
    expect(res.status).toBe(404);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test('corpo inválido retorna erro padronizado', async () => {
    const res = await client.post('/v1/accounts', { nickname: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
  });
});
