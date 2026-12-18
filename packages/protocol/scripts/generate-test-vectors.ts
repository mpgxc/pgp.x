/**
 * Gera os vetores de teste de interoperabilidade em test-vectors/.
 *
 * A chave privada é gerada só em memória e descartada: o repositório guarda
 * apenas chave pública, payload e assinatura, que bastam para verificar.
 * Rode novamente apenas se o formato do protocolo mudar.
 */
import * as openpgp from 'openpgp';
import { buildAuthEnvelope, bytesToBase64, encodeCanonical } from '../src';
import { keyGenerationOptions } from '../src/openpgp';

const outDir = new URL('../test-vectors/', import.meta.url);

const { privateKey, publicKey } = await openpgp.generateKey({
  ...keyGenerationOptions('vector_alice'),
  format: 'object',
});
const fingerprint = privateKey.getFingerprint();

const envelope = buildAuthEnvelope({
  challengeId: '00000000-0000-4000-8000-000000000001',
  nonce: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  nickname: 'vector_alice',
  keyFingerprint: fingerprint,
  issuedAt: '2026-12-18T00:00:00.000Z',
  expiresAt: '2026-12-18T00:02:00.000Z',
});
const payload = encodeCanonical(envelope);
const signature = await openpgp.sign({
  message: await openpgp.createMessage({ binary: payload }),
  signingKeys: privateKey,
  detached: true,
  format: 'armored',
});

await Bun.write(new URL('alice.pub.asc', outDir), publicKey.armor());
await Bun.write(new URL('auth-envelope.v1.json', outDir), payload);
await Bun.write(new URL('auth-envelope.v1.json.asc', outDir), signature as string);
await Bun.write(
  new URL('vectors.json', outDir),
  JSON.stringify(
    {
      note: 'Vetores de verificação: a chave privada que os gerou não é guardada.',
      fingerprint,
      authEnvelope: {
        payloadFile: 'auth-envelope.v1.json',
        payloadBase64: bytesToBase64(payload),
        signatureFile: 'auth-envelope.v1.json.asc',
      },
    },
    null,
    2,
  ) + '\n',
);
console.log('vetores gerados para', fingerprint);
