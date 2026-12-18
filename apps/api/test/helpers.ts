import { SQL } from 'bun';
import * as openpgp from 'openpgp';
import {
  type ChallengeView,
  buildAuthEnvelope,
  bytesToBase64,
  encodeCanonical,
} from '@opensocial/protocol';
import { keyGenerationOptions } from '@opensocial/protocol/openpgp';
import { createApp } from '../src/app';
import type { Config } from '../src/config';
import { migrate } from '../src/migrate';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL não definida. Copie .env.example para .env na raiz do repositório.');
}
export const TEST_DATABASE_URL = testDatabaseUrl;
export const ORIGIN = 'http://localhost:5173';

export async function setupDatabase(): Promise<SQL> {
  const db = new SQL(TEST_DATABASE_URL, { max: 4 });
  await db.unsafe('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(db);
  return db;
}

export async function resetDatabase(db: SQL) {
  await db.unsafe('TRUNCATE accounts CASCADE');
}

export class TestClock {
  current = new Date();
  readonly now = () => new Date(this.current);
  advance(ms: number) {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export function testConfig(overrides: Partial<Config> = {}): Config {
  return {
    databaseUrl: TEST_DATABASE_URL,
    port: 0,
    allowedOrigins: [ORIGIN],
    production: false,
    webDist: null,
    rateLimit: null,
    trustProxy: false,
    ...overrides,
  };
}

/** Cliente HTTP de teste com cookie jar mínimo, como um navegador na mesma origem. */
export class TestClient {
  private cookies = new Map<string, string>();

  constructor(private readonly app: ReturnType<typeof createApp>) {}

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await this.app.handle(
      new Request(`http://localhost${path}`, {
        method,
        headers: {
          origin: ORIGIN,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(this.cookies.size ? { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(';');
      const [name, value] = pair!.split('=');
      if (!value || /expires=Thu, 01 Jan 1970/i.test(header) || /max-age=0/i.test(header)) this.cookies.delete(name!);
      else this.cookies.set(name!, value);
    }
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  }

  get = (path: string) => this.request('GET', path);
  post = (path: string, body?: unknown, headers?: Record<string, string>) => this.request('POST', path, body, headers);
}

/** Identidade de teste gerada como o frontend faz. Nunca use chaves reais. */
export async function createIdentity(nickname: string) {
  const { privateKey, publicKey } = await openpgp.generateKey({ ...keyGenerationOptions(nickname), format: 'object' });
  return { nickname, privateKey, publicKey: publicKey.armor() };
}

export async function signPayload(payload: Uint8Array, privateKey: openpgp.PrivateKey) {
  return (await openpgp.sign({
    message: await openpgp.createMessage({ binary: payload }),
    signingKeys: privateKey,
    detached: true,
  })) as string;
}

export async function signChallenge(challenge: ChallengeView, privateKey: openpgp.PrivateKey) {
  const payload = encodeCanonical(buildAuthEnvelope(challenge));
  return { payload: bytesToBase64(payload), signature: await signPayload(payload, privateKey) };
}
