/**
 * Política de chaves da POC.
 *
 * Usamos chaves OpenPGP v4 com EdDSA legado (Ed25519) para assinatura e
 * ECDH Curve25519 para criptografia. O tipo padrão do OpenPGP.js 6
 * (`curve25519`, algoritmos Ed25519/X25519 do RFC 9580) NÃO é verificável pelo
 * GnuPG 2.4, o que quebraria a verificação fora da plataforma. Ver
 * docs/architecture.md, seção "Política de chaves".
 */
export const KEY_POLICY = {
  version: 4,
  signingAlgorithm: 'eddsaLegacy',
  signingCurve: 'ed25519Legacy',
  encryptionAlgorithm: 'ecdh',
  encryptionCurve: 'curve25519Legacy',
} as const;

/** Tolerância de relógio entre cliente e servidor. */
export const CLOCK_SKEW_MS = 5 * 60_000;
export const MAX_PUBLIC_KEY_ARMOR_LENGTH = 16 * 1024;
export const MAX_SIGNATURE_ARMOR_LENGTH = 4 * 1024;
export const FINGERPRINT_PATTERN = /^[0-9a-f]{40}$/;

export function formatFingerprint(fingerprint: string): string {
  return fingerprint.toUpperCase().replace(/(.{4})/g, '$1 ').trim();
}
