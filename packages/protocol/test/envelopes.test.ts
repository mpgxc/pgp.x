import { describe, expect, test } from 'bun:test';
import { buildAuthEnvelope, decodeCanonical, encodeCanonical, normalizeNickname, isValidNickname, parseAuthEnvelope } from '../src';

const challenge = {
  challengeId: '6f1c2f9e-6c1b-4a51-9b39-1f0f2c7f7d10',
  nonce: 'q3Jm1nX0w8pP7wJ8l7cQx2r6yE4ZcVn1bT0kS9aHfGd',
  nickname: 'mpgxc',
  keyFingerprint: 'a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8c9d0',
  issuedAt: '2026-12-18T00:00:00.000Z',
  expiresAt: '2026-12-18T00:02:00.000Z',
};

describe('nickname', () => {
  test('normaliza e valida', () => {
    expect(normalizeNickname(' @MpGxc ')).toBe('mpgxc');
    expect(isValidNickname('mpgxc')).toBe(true);
    expect(isValidNickname('ab')).toBe(false);
    expect(isValidNickname('1abc')).toBe(false);
    expect(isValidNickname('a-b-c')).toBe(false);
  });
});

describe('envelope de autenticação', () => {
  test('ida e volta pela forma canônica', () => {
    const envelope = buildAuthEnvelope(challenge);
    expect(parseAuthEnvelope(decodeCanonical(encodeCanonical(envelope)))).toEqual(envelope);
  });

  test('rejeita domínio diferente (assinatura cross-protocol)', () => {
    expect(() => parseAuthEnvelope({ ...buildAuthEnvelope(challenge), type: 'opensocial.post' })).toThrow('Domínio');
  });

  test('rejeita campos extras ou ausentes', () => {
    expect(() => parseAuthEnvelope({ ...buildAuthEnvelope(challenge), extra: 1 })).toThrow('inesperados');
    const { nonce: _, ...missing } = buildAuthEnvelope(challenge);
    expect(() => parseAuthEnvelope(missing)).toThrow('inesperados');
  });

  test('rejeita formatos inválidos', () => {
    const base = buildAuthEnvelope(challenge);
    expect(() => parseAuthEnvelope({ ...base, nonce: 'curto' })).toThrow('nonce');
    expect(() => parseAuthEnvelope({ ...base, key_fingerprint: 'XYZ' })).toThrow('key_fingerprint');
    expect(() => parseAuthEnvelope({ ...base, issued_at: '2026-12-18' })).toThrow('issued_at');
    expect(() => parseAuthEnvelope({ ...base, version: 2 })).toThrow('Versão');
  });
});
