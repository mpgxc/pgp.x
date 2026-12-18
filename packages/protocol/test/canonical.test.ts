import { describe, expect, test } from 'bun:test';
import { ProtocolError, canonicalize, decodeCanonical, encodeCanonical, utf8Encode } from '../src';

describe('serialização canônica', () => {
  test('ordena chaves recursivamente e remove espaços', () => {
    expect(canonicalize({ b: 1, a: { d: [true, null], c: 'x' } })).toBe('{"a":{"c":"x","d":[true,null]},"b":1}');
  });

  test('preserva unicode como UTF-8', () => {
    const bytes = encodeCanonical({ text: 'olá 🌱' });
    expect(decodeCanonical(bytes)).toEqual({ text: 'olá 🌱' });
  });

  test.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])('rejeita número %p', (n) => {
    expect(() => canonicalize({ n })).toThrow(ProtocolError);
  });

  test('rejeita undefined, funções e objetos não simples', () => {
    expect(() => canonicalize({ a: undefined })).toThrow(ProtocolError);
    expect(() => canonicalize(new Date())).toThrow(ProtocolError);
    expect(() => canonicalize(() => 1)).toThrow(ProtocolError);
  });

  test.each([
    ['espaços', '{"a": 1}'],
    ['ordem de chaves', '{"b":1,"a":2}'],
    ['chave duplicada', '{"a":1,"a":1}'],
    ['escape desnecessário', '{"a":"\\u0061"}'],
  ])('rejeita payload não canônico (%s)', (_, text) => {
    expect(() => decodeCanonical(utf8Encode(text))).toThrow('canônica');
  });

  test('rejeita BOM', () => {
    expect(() => decodeCanonical(utf8Encode('\uFEFF{"a":1}'))).toThrow(ProtocolError);
  });

  test('rejeita UTF-8 inválido', () => {
    expect(() => decodeCanonical(new Uint8Array([0x7b, 0xff, 0x7d]))).toThrow('UTF-8');
  });
});
