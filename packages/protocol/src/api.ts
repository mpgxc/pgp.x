/**
 * Contratos HTTP da API v1 compartilhados entre apps/api e apps/web.
 * JSON da API usa camelCase; envelopes assinados usam snake_case (formato do protocolo).
 */

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export type AccountStatus = 'pending' | 'active' | 'suspended';
export type KeyStatus = 'pending' | 'active' | 'rotated' | 'revoked';

export interface AccountView {
  id: string;
  nickname: string;
  displayName: string | null;
  status: AccountStatus;
  createdAt: string;
}

export interface KeyView {
  fingerprint: string;
  algorithm: string;
  status: KeyStatus;
  createdAt: string;
  expiresAt: string | null;
  publicKey: string;
}

export interface ChallengeView {
  challengeId: string;
  nonce: string;
  nickname: string;
  keyFingerprint: string;
  issuedAt: string;
  expiresAt: string;
}

export interface CreateAccountRequest {
  nickname: string;
  publicKey: string;
}

export interface CreateAccountResponse {
  account: AccountView;
  key: KeyView;
  challenge: ChallengeView;
}

export interface RequestChallengeRequest {
  nickname: string;
}

export interface VerifyChallengeRequest {
  /** Bytes exatos do envelope canônico, em base64. */
  payload: string;
  /** Assinatura OpenPGP detached em armor. */
  signature: string;
}

export interface SessionView {
  account: AccountView;
  key: KeyView;
  expiresAt: string;
}

export interface PublicProfileView {
  nickname: string;
  displayName: string | null;
  createdAt: string;
  activeKey: Pick<KeyView, 'fingerprint' | 'algorithm' | 'createdAt' | 'expiresAt'> | null;
}

export interface AccountKeysView {
  nickname: string;
  keys: KeyView[];
}
