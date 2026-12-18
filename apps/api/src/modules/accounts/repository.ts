import type { AccountStatus } from '@opensocial/protocol';
import type { Database } from '../../shared/database';

export interface AccountRow {
  id: string;
  nickname: string;
  display_name: string | null;
  status: AccountStatus;
  created_at: Date;
  activated_at: Date | null;
}

export const accountsRepository = {
  async findByNickname(db: Database, nickname: string): Promise<AccountRow | null> {
    const [row] = await db`SELECT * FROM accounts WHERE nickname = ${nickname}`;
    return row ?? null;
  },

  async findById(db: Database, id: string): Promise<AccountRow | null> {
    const [row] = await db`SELECT * FROM accounts WHERE id = ${id}`;
    return row ?? null;
  },

  async insertPending(db: Database, nickname: string, now: Date): Promise<AccountRow> {
    const [row] = await db`
      INSERT INTO accounts (nickname, status, created_at)
      VALUES (${nickname}, 'pending', ${now})
      RETURNING *`;
    return row;
  },

  async activate(db: Database, id: string, now: Date): Promise<AccountRow> {
    const [row] = await db`
      UPDATE accounts SET status = 'active', activated_at = ${now}
      WHERE id = ${id} AND status = 'pending'
      RETURNING *`;
    return row;
  },

  /**
   * Remove cadastros pendentes que nunca foram ativados e expiraram, liberando
   * o nickname e o fingerprint. Contas ativas nunca são removidas aqui.
   */
  async deleteExpiredPending(
    db: Database,
    filter: { nickname: string; fingerprint: string; createdBefore: Date },
  ): Promise<number> {
    const rows = await db`
      DELETE FROM accounts
      WHERE status = 'pending'
        AND created_at < ${filter.createdBefore}
        AND (
          nickname = ${filter.nickname}
          OR id IN (SELECT account_id FROM cryptographic_keys WHERE fingerprint = ${filter.fingerprint})
        )
      RETURNING id`;
    return rows.length;
  },
};
