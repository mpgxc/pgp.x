import type { AccountView, KeyView, PublicProfileView } from '@opensocial/protocol';
import type { AccountRow } from './repository';

export function toAccountView(row: AccountRow): AccountView {
  return {
    id: row.id,
    nickname: row.nickname,
    displayName: row.display_name,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}

export function toPublicProfile(row: AccountRow, activeKey: KeyView | null): PublicProfileView {
  return {
    nickname: row.nickname,
    displayName: row.display_name,
    createdAt: row.created_at.toISOString(),
    activeKey: activeKey && {
      fingerprint: activeKey.fingerprint,
      algorithm: activeKey.algorithm,
      createdAt: activeKey.createdAt,
      expiresAt: activeKey.expiresAt,
    },
  };
}
