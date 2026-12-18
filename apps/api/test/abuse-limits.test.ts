import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import { createApp } from '../src/app';
import { CHALLENGE_TTL_MS, MAX_UNEXPIRED_CHALLENGES } from '../src/modules/authentication/service';
import { FixedWindowRateLimiter } from '../src/shared/rate-limit';
import { TestClient, TestClock, createIdentity, resetDatabase, setupDatabase, signChallenge, testConfig } from './helpers';

let db: SQL;
let clock: TestClock;
let alice: Awaited<ReturnType<typeof createIdentity>>;

beforeAll(async () => {
  db = await setupDatabase();
  alice = await createIdentity('alice');
});
afterAll(() => db.close());
beforeEach(async () => {
  await resetDatabase(db);
  clock = new TestClock();
});

async function activate(client: TestClient) {
  const created = await client.post('/v1/accounts', { nickname: 'alice', publicKey: alice.publicKey });
  expect((await client.post('/v1/auth/verify', await signChallenge(created.body.challenge, alice.privateKey))).status).toBe(200);
}

const countChallenges = async () => (await db`SELECT count(*)::int AS c FROM auth_challenges`)[0].c as number;
const countSessions = async () => (await db`SELECT count(*)::int AS c FROM sessions`)[0].c as number;

describe('limites por conta', () => {
  test('teto de challenges válidos por conta e limpeza dos vencidos', async () => {
    const client = new TestClient(createApp({ db, config: testConfig(), clock: clock.now }));
    await activate(client); // o cadastro já emitiu 1 challenge (consumido, ainda não vencido)

    for (let i = 1; i < MAX_UNEXPIRED_CHALLENGES; i++) {
      expect((await client.post('/v1/auth/challenges', { nickname: 'alice' })).status).toBe(201);
    }
    const blocked = await client.post('/v1/auth/challenges', { nickname: 'alice' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('too_many_challenges');
    expect(await countChallenges()).toBe(MAX_UNEXPIRED_CHALLENGES);

    clock.advance(CHALLENGE_TTL_MS + 1);
    expect((await client.post('/v1/auth/challenges', { nickname: 'alice' })).status).toBe(201);
    expect(await countChallenges()).toBe(1);
  });

  test('sessões revogadas ou expiradas são removidas no login seguinte', async () => {
    const client = new TestClient(createApp({ db, config: testConfig(), clock: clock.now }));
    await activate(client);
    await client.post('/v1/auth/logout');
    for (let i = 0; i < 2; i++) {
      const challenge = await client.post('/v1/auth/challenges', { nickname: 'alice' });
      expect((await client.post('/v1/auth/verify', await signChallenge(challenge.body, alice.privateKey))).status).toBe(200);
    }
    // a revogada saiu; restam as duas sessões ativas
    expect(await countSessions()).toBe(2);
    expect((await db`SELECT count(*)::int AS c FROM sessions WHERE revoked_at IS NOT NULL`)[0].c).toBe(0);
  });
});

describe('limite por IP', () => {
  const config = testConfig({ rateLimit: { windowMs: 60_000, max: 3 }, trustProxy: true });

  test('bloqueia após o limite com 429 e Retry-After, por IP', async () => {
    const client = new TestClient(createApp({ db, config, clock: clock.now }));
    const from = (ip: string) => client.post('/v1/auth/challenges', { nickname: 'ghost' }, { 'x-forwarded-for': `${ip}, 10.0.0.1` });

    for (let i = 0; i < 3; i++) expect((await from('203.0.113.7')).status).toBe(404);
    const limited = await from('203.0.113.7');
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('too_many_requests');
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);

    expect((await from('198.51.100.9')).status).toBe(404);
  });

  test('leituras não entram no limite', async () => {
    const client = new TestClient(createApp({ db, config, clock: clock.now }));
    for (let i = 0; i < 5; i++) expect((await client.get('/v1/accounts/ghost')).status).toBe(404);
  });
});

describe('FixedWindowRateLimiter', () => {
  test('libera após a janela e limita o tamanho do mapa', () => {
    let now = 0;
    const limiter = new FixedWindowRateLimiter({ windowMs: 1000, max: 1 }, () => now, 3);
    expect(limiter.consume('a')).toBe(0);
    expect(limiter.consume('a')).toBe(1);
    now = 1000;
    expect(limiter.consume('a')).toBe(0);
    for (const key of ['b', 'c', 'd', 'e']) limiter.consume(key);
    expect(limiter.size).toBeLessThanOrEqual(3);
  });
});
