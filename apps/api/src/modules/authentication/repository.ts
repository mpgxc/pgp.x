import type { Database } from '../../shared/database';

export interface ChallengeRow {
  id: string;
  account_id: string;
  key_id: string;
  nonce_hash: Uint8Array;
  issued_at: Date;
  expires_at: Date;
  consumed_at: Date | null;
}

export interface SessionRow {
  id: string;
  account_id: string;
  key_id: string;
  created_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
}

export const challengesRepository = {
  async insert(
    db: Database,
    challenge: { accountId: string; keyId: string; nonceHash: Uint8Array; issuedAt: Date; expiresAt: Date },
  ): Promise<ChallengeRow> {
    const [row] = await db`
      INSERT INTO auth_challenges (account_id, key_id, nonce_hash, issued_at, expires_at)
      VALUES (${challenge.accountId}, ${challenge.keyId}, ${challenge.nonceHash}, ${challenge.issuedAt}, ${challenge.expiresAt})
      RETURNING *`;
    return row;
  },

  /** Remove challenges vencidos da conta (chamado a cada nova emissão). */
  async deleteExpiredForAccount(db: Database, accountId: string, now: Date): Promise<void> {
    await db`DELETE FROM auth_challenges WHERE account_id = ${accountId} AND expires_at <= ${now}`;
  },

  /** Challenges ainda válidos da conta, consumidos ou não. */
  async countUnexpiredForAccount(db: Database, accountId: string, now: Date): Promise<number> {
    const [row] = await db`
      SELECT count(*)::int AS count FROM auth_challenges
      WHERE account_id = ${accountId} AND expires_at > ${now}`;
    return row.count;
  },

  /**
   * Consome o challenge de forma atômica: só uma requisição concorrente
   * consegue marcá-lo como usado. Retorna null se não existe ou já foi usado.
   */
  async consume(db: Database, id: string, now: Date): Promise<ChallengeRow | null> {
    const [row] = await db`
      UPDATE auth_challenges SET consumed_at = ${now}
      WHERE id = ${id} AND consumed_at IS NULL
      RETURNING *`;
    return row ?? null;
  },
};

export const sessionsRepository = {
  async insert(
    db: Database,
    session: { accountId: string; keyId: string; tokenHash: Uint8Array; now: Date; expiresAt: Date },
  ): Promise<SessionRow> {
    const [row] = await db`
      INSERT INTO sessions (account_id, key_id, token_hash, created_at, expires_at)
      VALUES (${session.accountId}, ${session.keyId}, ${session.tokenHash}, ${session.now}, ${session.expiresAt})
      RETURNING id, account_id, key_id, created_at, expires_at, revoked_at`;
    return row;
  },

  /** Sessão válida apenas se a conta e a chave usada no login continuam ativas. */
  async findActiveByTokenHash(db: Database, tokenHash: Uint8Array, now: Date): Promise<SessionRow | null> {
    const [row] = await db`
      SELECT s.id, s.account_id, s.key_id, s.created_at, s.expires_at, s.revoked_at
      FROM sessions s
      JOIN accounts a ON a.id = s.account_id AND a.status = 'active'
      JOIN cryptographic_keys k ON k.id = s.key_id AND k.status = 'active'
      WHERE s.token_hash = ${tokenHash} AND s.revoked_at IS NULL AND s.expires_at > ${now}`;
    return row ?? null;
  },

  /** Remove sessões expiradas ou revogadas da conta (chamado a cada login). */
  async deleteStaleForAccount(db: Database, accountId: string, now: Date): Promise<void> {
    await db`
      DELETE FROM sessions
      WHERE account_id = ${accountId} AND (expires_at <= ${now} OR revoked_at IS NOT NULL)`;
  },

  async revokeByTokenHash(db: Database, tokenHash: Uint8Array, now: Date): Promise<void> {
    await db`UPDATE sessions SET revoked_at = ${now} WHERE token_hash = ${tokenHash} AND revoked_at IS NULL`;
  },
};
