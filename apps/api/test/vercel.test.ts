import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { SQL } from 'bun';
import { MAX_BODY_BYTES, createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { ORIGIN, setupDatabase, testConfig } from './helpers';

const base = { DATABASE_URL: 'postgres://x', NODE_ENV: 'production' };

describe('configuração na Vercel', () => {
  test('aceita as URLs do deploy como origem e confia no X-Forwarded-For', () => {
    const config = loadConfig({
      ...base,
      VERCEL: '1',
      VERCEL_URL: 'pgp-x-abc123.vercel.app',
      VERCEL_BRANCH_URL: 'pgp-x-git-main.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'pgp-x.vercel.app',
    });
    expect(config.allowedOrigins).toEqual([
      'https://pgp-x-abc123.vercel.app',
      'https://pgp-x-git-main.vercel.app',
      'https://pgp-x.vercel.app',
    ]);
    expect(config.trustProxy).toBe(true);
    expect(config.webDist).toBeNull();
  });

  test('APP_ORIGIN soma um domínio próprio sem duplicar', () => {
    const config = loadConfig({ ...base, VERCEL: '1', VERCEL_URL: 'a.vercel.app', APP_ORIGIN: 'https://opensocial.dev, https://a.vercel.app' });
    expect(config.allowedOrigins).toEqual(['https://opensocial.dev', 'https://a.vercel.app']);
  });

  test('fora da Vercel nada muda', () => {
    const config = loadConfig({ DATABASE_URL: 'postgres://x' });
    expect(config.allowedOrigins).toEqual(['http://localhost:5173']);
    expect(config.trustProxy).toBe(false);
  });
});

describe('limite de corpo', () => {
  let db: SQL;
  beforeAll(async () => {
    db = await setupDatabase();
  });
  afterAll(() => db.close());

  test('recusa corpo acima de 64 KB mesmo sem Bun.serve', async () => {
    const app = createApp({ db, config: testConfig() });
    const response = await app.handle(
      new Request(`${ORIGIN}/v1/accounts`, {
        method: 'POST',
        headers: { origin: ORIGIN, 'content-type': 'application/json', 'content-length': String(MAX_BODY_BYTES + 1) },
        body: 'x'.repeat(MAX_BODY_BYTES + 1),
      }),
    );
    expect(response.status).toBe(413);
    expect((await response.json()).error.code).toBe('payload_too_large');
  });
});
