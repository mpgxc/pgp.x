import { ProtocolError } from '../errors';
import { FINGERPRINT_PATTERN } from '../key-policy';
import { isValidNickname } from '../nickname';
import type { ChallengeView } from '../api';

export const AUTH_ENVELOPE_TYPE = 'opensocial.auth';
export const AUTH_ENVELOPE_VERSION = 1;

/**
 * Envelope assinado pelo cliente para provar posse da chave privada.
 * O campo `type` define o domínio da assinatura e impede reaproveitá-la em
 * outro contexto do protocolo (por exemplo, como publicação).
 */
export interface AuthEnvelope {
  type: typeof AUTH_ENVELOPE_TYPE;
  version: typeof AUTH_ENVELOPE_VERSION;
  challenge_id: string;
  nonce: string;
  nickname: string;
  key_fingerprint: string;
  issued_at: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** 256 bits em base64url sem padding. */
const NONCE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const FIELDS = ['challenge_id', 'issued_at', 'key_fingerprint', 'nickname', 'nonce', 'type', 'version'];

export function buildAuthEnvelope(challenge: ChallengeView): AuthEnvelope {
  return {
    type: AUTH_ENVELOPE_TYPE,
    version: AUTH_ENVELOPE_VERSION,
    challenge_id: challenge.challengeId,
    nonce: challenge.nonce,
    nickname: challenge.nickname,
    key_fingerprint: challenge.keyFingerprint,
    issued_at: challenge.issuedAt,
  };
}

function invalid(message: string): never {
  throw new ProtocolError('envelope_invalid', message);
}

export function parseAuthEnvelope(value: unknown): AuthEnvelope {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    invalid('Envelope de autenticação deve ser um objeto.');
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length !== FIELDS.length || keys.some((key, i) => key !== FIELDS[i])) {
    invalid('Envelope de autenticação com campos inesperados.');
  }
  if (record.type !== AUTH_ENVELOPE_TYPE) invalid('Domínio do envelope inválido.');
  if (record.version !== AUTH_ENVELOPE_VERSION) invalid('Versão do envelope não suportada.');

  const { challenge_id, nonce, nickname, key_fingerprint, issued_at } = record;
  if (typeof challenge_id !== 'string' || !UUID_PATTERN.test(challenge_id)) invalid('challenge_id inválido.');
  if (typeof nonce !== 'string' || !NONCE_PATTERN.test(nonce)) invalid('nonce inválido.');
  if (typeof nickname !== 'string' || !isValidNickname(nickname)) invalid('nickname inválido.');
  if (typeof key_fingerprint !== 'string' || !FINGERPRINT_PATTERN.test(key_fingerprint)) {
    invalid('key_fingerprint inválido.');
  }
  if (typeof issued_at !== 'string' || !ISO_UTC_PATTERN.test(issued_at)) invalid('issued_at inválido.');

  return record as unknown as AuthEnvelope;
}
