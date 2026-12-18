import { ProtocolError } from './errors';
import { bytesEqual, utf8DecodeStrict, utf8Encode } from './encoding';

/**
 * Serialização canônica v1 dos envelopes OpenSocial.
 *
 * Regras:
 * - JSON sem espaços em branco, codificado em UTF-8, sem BOM.
 * - Chaves de objeto ordenadas por unidade de código UTF-16 (ordem padrão do JS).
 * - Strings escapadas como `JSON.stringify` (equivalente ao RFC 8785).
 * - Números: apenas inteiros seguros. Ponto flutuante é proibido para evitar
 *   divergência de representação entre implementações.
 * - Tipos aceitos: null, boolean, string, inteiro, array e objeto simples.
 *
 * O backend preserva os bytes recebidos. A canonicalização serve para garantir
 * que exista uma única representação válida de cada envelope: um payload que não
 * seja canônico é rejeitado, não normalizado.
 */
export type CanonicalValue =
  | null
  | boolean
  | number
  | string
  | CanonicalValue[]
  | { [key: string]: CanonicalValue };

export const MAX_CANONICAL_DEPTH = 16;

function serialize(value: unknown, depth: number): string {
  if (depth > MAX_CANONICAL_DEPTH) {
    throw new ProtocolError('payload_too_deep', 'Payload excede a profundidade máxima.');
  }
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'string':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isSafeInteger(value)) {
        throw new ProtocolError('payload_invalid_number', 'Apenas inteiros seguros são permitidos.');
      }
      return Object.is(value, -0) ? '0' : String(value);
    case 'object': {
      if (Array.isArray(value)) {
        return `[${value.map((item) => serialize(item, depth + 1)).join(',')}]`;
      }
      const proto = Object.getPrototypeOf(value);
      if (proto !== Object.prototype && proto !== null) {
        throw new ProtocolError('payload_invalid_type', 'Apenas objetos simples são permitidos.');
      }
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      return `{${keys.map((key) => `${JSON.stringify(key)}:${serialize(record[key], depth + 1)}`).join(',')}}`;
    }
    default:
      throw new ProtocolError('payload_invalid_type', `Tipo não suportado: ${typeof value}.`);
  }
}

export function canonicalize(value: unknown): string {
  return serialize(value, 0);
}

export function encodeCanonical(value: unknown): Uint8Array<ArrayBuffer> {
  return utf8Encode(canonicalize(value));
}

/**
 * Decodifica bytes de um envelope e exige que já estejam na forma canônica.
 * Rejeita UTF-8 inválido, BOM, espaços, chaves fora de ordem ou duplicadas.
 */
export function decodeCanonical(bytes: Uint8Array): unknown {
  let text: string;
  let parsed: unknown;
  try {
    text = utf8DecodeStrict(bytes);
    parsed = JSON.parse(text);
  } catch {
    throw new ProtocolError('payload_malformed', 'Payload não é JSON UTF-8 válido.');
  }
  if (!bytesEqual(encodeCanonical(parsed), bytes)) {
    throw new ProtocolError('payload_not_canonical', 'Payload não está na serialização canônica.');
  }
  return parsed;
}
