import {
  type ChallengeView,
  ProtocolError,
  type SessionView,
  type VerifyChallengeRequest,
  base64ToBytes,
  bytesToBase64Url,
  decodeCanonical,
  normalizeNickname,
  parseAuthEnvelope,
} from '@opensocial/protocol';
import { verifyDetachedSignature } from '@opensocial/protocol/openpgp';
import type { Clock } from '../../shared/clock';
import { constantTimeEqual, randomBase64Url, sha256 } from '../../shared/crypto';
import type { Database } from '../../shared/database';
import { badRequest, forbidden, notFound, tooManyRequests, unauthorized } from '../../shared/errors';
import { PENDING_ACCOUNT_TTL_MS } from '../accounts/policy';
import { type AccountRow, accountsRepository } from '../accounts/repository';
import type { ChallengeIssuer } from '../accounts/service';
import { toAccountView } from '../accounts/views';
import { type KeyRow, keysRepository } from '../identity/repository';
import { toKeyView } from '../identity/views';
import { challengesRepository, sessionsRepository } from './repository';

export const CHALLENGE_TTL_MS = 2 * 60_000;
export const SESSION_TTL_MS = 7 * 24 * 60 * 60_000;
export const MAX_AUTH_PAYLOAD_BYTES = 2048;
/** Challenges válidos simultâneos por conta (limita emissão a 5 a cada CHALLENGE_TTL_MS). */
export const MAX_UNEXPIRED_CHALLENGES = 5;

export interface AuthenticatedSession {
  sessionId: string;
  account: AccountRow;
  key: KeyRow;
  expiresAt: Date;
}

export interface VerifyResult {
  token: string;
  expiresAt: Date;
  session: SessionView;
}

interface Deps {
  db: Database;
  clock: Clock;
}

const invalidChallenge = () => unauthorized('challenge_invalid', 'Challenge inválido ou já utilizado.');

export class AuthService implements ChallengeIssuer {
  constructor(private readonly deps: Deps) {}

  async issueChallenge(db: Database, account: AccountRow, key: KeyRow): Promise<ChallengeView> {
    const issuedAt = this.deps.clock();
    // Mantém a tabela limitada: vencidos saem, e cada conta tem um teto de challenges válidos.
    await challengesRepository.deleteExpiredForAccount(db, account.id, issuedAt);
    if ((await challengesRepository.countUnexpiredForAccount(db, account.id, issuedAt)) >= MAX_UNEXPIRED_CHALLENGES) {
      throw tooManyRequests('too_many_challenges', 'Muitas tentativas para esta conta. Aguarde alguns minutos.');
    }
    const nonce = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const expiresAt = new Date(issuedAt.getTime() + CHALLENGE_TTL_MS);
    const row = await challengesRepository.insert(db, {
      accountId: account.id,
      keyId: key.id,
      nonceHash: sha256(nonce),
      issuedAt,
      expiresAt,
    });
    return {
      challengeId: row.id,
      nonce,
      nickname: account.nickname,
      keyFingerprint: key.fingerprint,
      issuedAt: issuedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };
  }

  async requestChallenge(nicknameInput: string): Promise<ChallengeView> {
    const { db, clock } = this.deps;
    const account = await accountsRepository.findByNickname(db, normalizeNickname(nicknameInput));
    if (!account || this.isExpiredPending(account, clock())) {
      throw notFound('account_not_found', 'Conta não encontrada.');
    }
    if (account.status === 'suspended') {
      throw forbidden('account_suspended', 'Conta suspensa.');
    }
    const key = await keysRepository.findByAccountAndStatus(db, account.id, account.status === 'active' ? 'active' : 'pending');
    if (!key) throw forbidden('key_unavailable', 'A conta não possui chave utilizável.');
    return this.issueChallenge(db, account, key);
  }

  /**
   * Verifica o envelope `opensocial.auth` assinado e cria a sessão.
   * Se a conta estiver pendente, este é o passo que a ativa (prova de posse).
   */
  async verify(input: VerifyChallengeRequest): Promise<VerifyResult> {
    const { db, clock } = this.deps;
    const payload = decodePayload(input.payload);
    const envelope = parseAuthEnvelope(decodeCanonical(payload));
    const now = clock();

    // Consumo atômico antes de qualquer outra checagem: cada challenge vale
    // para exatamente uma tentativa, válida ou não (impede replay e força bruta).
    const challenge = await challengesRepository.consume(db, envelope.challenge_id, now);
    if (!challenge) throw invalidChallenge();
    if (challenge.expires_at.getTime() <= now.getTime()) {
      throw unauthorized('challenge_expired', 'Challenge expirado. Solicite um novo.');
    }

    const [account, key] = await Promise.all([
      accountsRepository.findById(db, challenge.account_id),
      keysRepository.findById(db, challenge.key_id),
    ]);
    if (
      !account ||
      !key ||
      account.nickname !== envelope.nickname ||
      key.fingerprint !== envelope.key_fingerprint ||
      challenge.issued_at.toISOString() !== envelope.issued_at ||
      !constantTimeEqual(sha256(envelope.nonce), new Uint8Array(challenge.nonce_hash))
    ) {
      throw invalidChallenge();
    }

    const pending = account.status === 'pending';
    if (account.status === 'suspended') throw forbidden('account_suspended', 'Conta suspensa.');
    if (pending && this.isExpiredPending(account, now)) {
      throw unauthorized('account_expired', 'Cadastro expirado. Crie a conta novamente.');
    }
    if (key.status !== (pending ? 'pending' : 'active')) {
      throw unauthorized('key_unavailable', 'A chave deste challenge não está mais ativa.');
    }

    try {
      await verifyDetachedSignature(payload, input.signature, key.public_key, now);
    } catch (error) {
      if (error instanceof ProtocolError) throw unauthorized(error.code, error.message);
      throw error;
    }

    const token = randomBase64Url(32);
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    const { activeAccount, activeKey } = await db.begin(async (tx) => {
      let activeAccount = account;
      let activeKey = key;
      if (pending) {
        activeAccount = await accountsRepository.activate(tx, account.id, now);
        activeKey = await keysRepository.activate(tx, key.id, now);
        if (!activeAccount || !activeKey) throw invalidChallenge();
        // O envelope assinado fica registrado como prova da ativação.
        await keysRepository.insertEvent(tx, {
          keyId: key.id,
          type: 'activated',
          signedEvent: payload,
          signature: input.signature,
          now,
        });
      }
      await sessionsRepository.deleteStaleForAccount(tx, account.id, now);
      await sessionsRepository.insert(tx, {
        accountId: account.id,
        keyId: key.id,
        tokenHash: sha256(token),
        now,
        expiresAt,
      });
      return { activeAccount, activeKey };
    });

    return {
      token,
      expiresAt,
      session: {
        account: toAccountView(activeAccount),
        key: toKeyView(activeKey),
        expiresAt: expiresAt.toISOString(),
      },
    };
  }

  async resolveSession(token: string | undefined): Promise<AuthenticatedSession | null> {
    if (!token || token.length > 128) return null;
    const { db, clock } = this.deps;
    const session = await sessionsRepository.findActiveByTokenHash(db, sha256(token), clock());
    if (!session) return null;
    const [account, key] = await Promise.all([
      accountsRepository.findById(db, session.account_id),
      keysRepository.findById(db, session.key_id),
    ]);
    if (!account || !key) return null;
    return { sessionId: session.id, account, key, expiresAt: session.expires_at };
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token || token.length > 128) return;
    await sessionsRepository.revokeByTokenHash(this.deps.db, sha256(token), this.deps.clock());
  }

  private isExpiredPending(account: AccountRow, now: Date): boolean {
    return account.status === 'pending' && account.created_at.getTime() + PENDING_ACCOUNT_TTL_MS <= now.getTime();
  }
}

function decodePayload(value: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(value);
  } catch {
    throw badRequest('payload_malformed', 'Payload deve estar em base64.');
  }
  if (bytes.length === 0 || bytes.length > MAX_AUTH_PAYLOAD_BYTES) {
    throw badRequest('payload_too_large', 'Payload vazio ou acima do limite.');
  }
  return bytes;
}

export function toSessionView(session: AuthenticatedSession): SessionView {
  return {
    account: toAccountView(session.account),
    key: toKeyView(session.key),
    expiresAt: session.expiresAt.toISOString(),
  };
}
