import type { KeyStatus } from '@opensocial/protocol';
import type { PublicKeyInfo } from '@opensocial/protocol/openpgp';
import type { Database } from '../../shared/database';

export interface KeyRow {
  id: string;
  account_id: string;
  fingerprint: string;
  key_id: string;
  algorithm: string;
  public_key: string;
  status: KeyStatus;
  key_created_at: Date;
  expires_at: Date | null;
  created_at: Date;
  activated_at: Date | null;
  revoked_at: Date | null;
}

export type KeyEventType = 'registered' | 'activated' | 'rotated' | 'revoked';

export const keysRepository = {
  async findByFingerprint(db: Database, fingerprint: string): Promise<KeyRow | null> {
    const [row] = await db`SELECT * FROM cryptographic_keys WHERE fingerprint = ${fingerprint}`;
    return row ?? null;
  },

  async findById(db: Database, id: string): Promise<KeyRow | null> {
    const [row] = await db`SELECT * FROM cryptographic_keys WHERE id = ${id}`;
    return row ?? null;
  },

  async findByAccountAndStatus(db: Database, accountId: string, status: KeyStatus): Promise<KeyRow | null> {
    const [row] = await db`
      SELECT * FROM cryptographic_keys
      WHERE account_id = ${accountId} AND status = ${status}
      ORDER BY created_at DESC
      LIMIT 1`;
    return row ?? null;
  },

  /** Histórico público: chaves que já foram ativadas (pendentes não aparecem). */
  async listPublicByAccount(db: Database, accountId: string): Promise<KeyRow[]> {
    return db`
      SELECT * FROM cryptographic_keys
      WHERE account_id = ${accountId} AND status <> 'pending'
      ORDER BY created_at DESC`;
  },

  async insertPending(db: Database, accountId: string, key: PublicKeyInfo, now: Date): Promise<KeyRow> {
    const [row] = await db`
      INSERT INTO cryptographic_keys
        (account_id, fingerprint, key_id, algorithm, public_key, status, key_created_at, expires_at, created_at)
      VALUES
        (${accountId}, ${key.fingerprint}, ${key.keyId}, ${key.algorithm}, ${key.armored}, 'pending',
         ${key.createdAt}, ${key.expiresAt}, ${now})
      RETURNING *`;
    return row;
  },

  async activate(db: Database, id: string, now: Date): Promise<KeyRow> {
    const [row] = await db`
      UPDATE cryptographic_keys SET status = 'active', activated_at = ${now}
      WHERE id = ${id} AND status = 'pending'
      RETURNING *`;
    return row;
  },

  async insertEvent(
    db: Database,
    event: { keyId: string; type: KeyEventType; signedEvent?: Uint8Array; signature?: string; now: Date },
  ): Promise<void> {
    await db`
      INSERT INTO key_events (key_id, event_type, signed_event, signature, created_at)
      VALUES (${event.keyId}, ${event.type}, ${event.signedEvent ?? null}, ${event.signature ?? null}, ${event.now})`;
  },
};
