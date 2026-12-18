import { bytesEqual, bytesToBase64Url } from '@opensocial/protocol';

export function randomBase64Url(byteLength = 32): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export function sha256(value: string | Uint8Array): Uint8Array {
  return new Uint8Array(new Bun.CryptoHasher('sha256').update(value).digest());
}

/** Comparação em tempo constante para hashes de mesmo tamanho. */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  return bytesEqual(a, b);
}
