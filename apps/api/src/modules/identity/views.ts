import type { KeyView } from '@opensocial/protocol';
import type { KeyRow } from './repository';

export function toKeyView(row: KeyRow): KeyView {
  return {
    fingerprint: row.fingerprint,
    algorithm: row.algorithm,
    status: row.status,
    createdAt: row.key_created_at.toISOString(),
    expiresAt: row.expires_at?.toISOString() ?? null,
    publicKey: row.public_key,
  };
}
