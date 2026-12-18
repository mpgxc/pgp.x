import { beforeAll, describe, expect, test } from 'bun:test';
import * as openpgp from 'openpgp';
import { encodeCanonical } from '../src';
import { inspectPublicKey, keyGenerationOptions, verifyDetachedSignature } from '../src/openpgp';

let alice: { privateKey: openpgp.PrivateKey; publicKey: openpgp.PublicKey };
let bob: { privateKey: openpgp.PrivateKey; publicKey: openpgp.PublicKey };

async function sign(data: Uint8Array, key: openpgp.PrivateKey, date?: Date) {
  return (await openpgp.sign({
    message: await openpgp.createMessage({ binary: data }),
    signingKeys: key,
    detached: true,
    date,
  })) as string;
}

beforeAll(async () => {
  alice = await openpgp.generateKey({ ...keyGenerationOptions('alice'), format: 'object' });
  bob = await openpgp.generateKey({ ...keyGenerationOptions('bob'), format: 'object' });
});

describe('política de chaves', () => {
  test('aceita chave gerada pela política', async () => {
    const info = await inspectPublicKey(alice.publicKey.armor());
    expect(info.fingerprint).toBe(alice.publicKey.getFingerprint());
    expect(info.algorithm).toBe('eddsaLegacy/ed25519Legacy');
    expect(info.expiresAt).toBeNull();
  });

  test('rejeita material de chave privada', async () => {
    await expect(inspectPublicKey(alice.privateKey.armor())).rejects.toMatchObject({ code: 'key_private_material' });
  });

  test('rejeita Ed25519 do RFC 9580 (incompatível com GnuPG 2.4)', async () => {
    const { publicKey } = await openpgp.generateKey({ type: 'curve25519', userIDs: [{ name: 'x' }], format: 'armored' });
    await expect(inspectPublicKey(publicKey)).rejects.toMatchObject({ code: 'key_unsupported' });
  });

  test('rejeita chave revogada', async () => {
    const { publicKey } = await openpgp.revokeKey({ key: alice.privateKey, format: 'object' });
    await expect(inspectPublicKey(publicKey.armor())).rejects.toMatchObject({ code: 'key_invalid' });
  });

  test('rejeita texto que não é chave', async () => {
    await expect(inspectPublicKey('nada')).rejects.toMatchObject({ code: 'key_malformed' });
  });

  test('rejeita múltiplas chaves no mesmo armor', async () => {
    const packets = new openpgp.PacketList();
    packets.push(...alice.publicKey.toPacketList(), ...bob.publicKey.toPacketList());
    const armored = openpgp.armor(openpgp.enums.armor.publicKey, packets.write());
    await expect(inspectPublicKey(armored)).rejects.toMatchObject({ code: 'key_malformed' });
  });
});

describe('verificação de assinatura detached', () => {
  const payload = encodeCanonical({ type: 'opensocial.auth', version: 1 });

  test('aceita assinatura válida sobre os bytes exatos', async () => {
    const result = await verifyDetachedSignature(payload, await sign(payload, alice.privateKey), alice.publicKey.armor());
    expect(result.signingKeyId).toBe(alice.publicKey.getKeyID().toHex());
  });

  test('rejeita payload alterado', async () => {
    const signature = await sign(payload, alice.privateKey);
    const tampered = payload.slice();
    tampered[3] = tampered[3]! ^ 1;
    await expect(verifyDetachedSignature(tampered, signature, alice.publicKey.armor())).rejects.toMatchObject({
      code: 'signature_invalid',
    });
  });

  test('rejeita assinatura de outra chave', async () => {
    const signature = await sign(payload, bob.privateKey);
    await expect(verifyDetachedSignature(payload, signature, alice.publicKey.armor())).rejects.toMatchObject({
      code: 'signature_invalid',
    });
  });

  test('rejeita assinatura truncada', async () => {
    const signature = await sign(payload, alice.privateKey);
    const truncated = signature.replace(/\n[^\n]+\n=/, '\n=');
    await expect(verifyDetachedSignature(payload, truncated, alice.publicKey.armor())).rejects.toHaveProperty('code');
  });

  test('tolera relógio do cliente levemente adiantado', async () => {
    const future = new Date(Date.now() + 60_000);
    const { privateKey, publicKey } = await openpgp.generateKey({ ...keyGenerationOptions('c'), date: future, format: 'object' });
    await expect(inspectPublicKey(publicKey.armor())).resolves.toBeDefined();
    await expect(verifyDetachedSignature(payload, await sign(payload, privateKey, future), publicKey.armor())).resolves.toBeDefined();
  });
});
