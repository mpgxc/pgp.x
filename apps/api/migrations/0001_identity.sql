-- Sprint 1: identidade, chaves, challenges e sessões.

CREATE TABLE accounts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nickname      text NOT NULL,
  display_name  text,
  avatar_url    text,
  status        text NOT NULL CHECK (status IN ('pending', 'active', 'suspended')),
  created_at    timestamptz NOT NULL,
  activated_at  timestamptz,
  CONSTRAINT accounts_nickname_format CHECK (nickname ~ '^[a-z][a-z0-9_]{2,19}$')
);
CREATE UNIQUE INDEX accounts_nickname_key ON accounts (nickname);

-- Histórico de chaves: uma chave nunca é sobrescrita; rotação cria nova linha.
CREATE TABLE cryptographic_keys (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  fingerprint     text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{40}$'),
  key_id          text NOT NULL,
  algorithm       text NOT NULL,
  public_key      text NOT NULL,
  status          text NOT NULL CHECK (status IN ('pending', 'active', 'rotated', 'revoked')),
  key_created_at  timestamptz NOT NULL,
  expires_at      timestamptz,
  created_at      timestamptz NOT NULL,
  activated_at    timestamptz,
  revoked_at      timestamptz
);
CREATE UNIQUE INDEX cryptographic_keys_fingerprint_key ON cryptographic_keys (fingerprint);
CREATE UNIQUE INDEX cryptographic_keys_one_active ON cryptographic_keys (account_id) WHERE status = 'active';
CREATE INDEX cryptographic_keys_account_idx ON cryptographic_keys (account_id);

-- Eventos da chave. signed_event/signature guardam a prova criptográfica, quando houver.
CREATE TABLE key_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_id        uuid NOT NULL REFERENCES cryptographic_keys (id) ON DELETE CASCADE,
  event_type    text NOT NULL CHECK (event_type IN ('registered', 'activated', 'rotated', 'revoked')),
  signed_event  bytea,
  signature     text,
  created_at    timestamptz NOT NULL
);
CREATE INDEX key_events_key_idx ON key_events (key_id, created_at);

-- O nonce nunca é persistido em claro: apenas seu SHA-256.
CREATE TABLE auth_challenges (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  key_id       uuid NOT NULL REFERENCES cryptographic_keys (id) ON DELETE CASCADE,
  nonce_hash   bytea NOT NULL,
  issued_at    timestamptz NOT NULL,
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz
);
CREATE INDEX auth_challenges_expires_idx ON auth_challenges (expires_at);

-- O token de sessão nunca é persistido em claro: apenas seu SHA-256.
CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  key_id      uuid NOT NULL REFERENCES cryptographic_keys (id) ON DELETE CASCADE,
  token_hash  bytea NOT NULL,
  created_at  timestamptz NOT NULL,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);
CREATE UNIQUE INDEX sessions_token_hash_key ON sessions (token_hash);
CREATE INDEX sessions_account_idx ON sessions (account_id);
