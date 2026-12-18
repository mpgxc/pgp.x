import * as openpgp from 'openpgp';
import { ProtocolError } from './errors';
import {
  CLOCK_SKEW_MS,
  KEY_POLICY,
  MAX_PUBLIC_KEY_ARMOR_LENGTH,
  MAX_SIGNATURE_ARMOR_LENGTH,
} from './key-policy';

/**
 * Operações OpenPGP compartilhadas por api e web. Exportado em
 * `@opensocial/protocol/openpgp` para que a SPA carregue o OpenPGP.js sob demanda.
 */
export function keyGenerationOptions(nickname: string) {
  return {
    type: 'ecc' as const,
    curve: KEY_POLICY.signingCurve,
    userIDs: [{ name: nickname }],
  };
}

export interface PublicKeyInfo {
  fingerprint: string;
  keyId: string;
  algorithm: string;
  createdAt: Date;
  expiresAt: Date | null;
  /** Chave pública reexportada em armor, contendo apenas a chave validada. */
  armored: string;
}

/** Lê e valida uma chave pública contra a política. Nunca aceita material privado. */
export async function inspectPublicKey(armored: string, now = new Date()): Promise<PublicKeyInfo> {
  if (armored.length > MAX_PUBLIC_KEY_ARMOR_LENGTH) {
    throw new ProtocolError('key_too_large', 'Chave pública excede o tamanho máximo.');
  }

  let keys: openpgp.Key[];
  try {
    keys = await openpgp.readKeys({ armoredKeys: armored });
  } catch {
    throw new ProtocolError('key_malformed', 'Não foi possível ler a chave OpenPGP.');
  }
  if (keys.length !== 1) {
    throw new ProtocolError('key_malformed', 'Envie exatamente uma chave pública.');
  }
  const key = keys[0]!;
  if (key.isPrivate()) {
    throw new ProtocolError('key_private_material', 'Material de chave privada nunca deve ser enviado.');
  }
  if (key.keyPacket.version !== KEY_POLICY.version) {
    throw new ProtocolError('key_unsupported', `Apenas chaves OpenPGP v${KEY_POLICY.version} são aceitas.`);
  }

  const primary = key.getAlgorithmInfo();
  if (primary.algorithm !== KEY_POLICY.signingAlgorithm || primary.curve !== KEY_POLICY.signingCurve) {
    throw new ProtocolError('key_unsupported', 'A chave primária deve ser EdDSA (Ed25519).');
  }

  const validityDate = new Date(now.getTime() + CLOCK_SKEW_MS);
  try {
    await key.verifyPrimaryKey(validityDate);
  } catch {
    throw new ProtocolError('key_invalid', 'Chave pública inválida, expirada ou revogada.');
  }

  let encryptionKey: Awaited<ReturnType<openpgp.Key['getEncryptionKey']>>;
  try {
    encryptionKey = await key.getEncryptionKey(undefined, validityDate);
  } catch {
    throw new ProtocolError('key_unsupported', 'A chave precisa de uma subchave de criptografia válida.');
  }
  const encryption = encryptionKey.getAlgorithmInfo();
  if (
    encryptionKey === key ||
    encryption.algorithm !== KEY_POLICY.encryptionAlgorithm ||
    encryption.curve !== KEY_POLICY.encryptionCurve
  ) {
    throw new ProtocolError('key_unsupported', 'A subchave de criptografia deve ser ECDH (Curve25519).');
  }

  const expiration = await key.getExpirationTime();
  return {
    fingerprint: key.getFingerprint(),
    keyId: key.getKeyID().toHex(),
    algorithm: `${primary.algorithm}/${primary.curve}`,
    createdAt: key.getCreationTime(),
    expiresAt: expiration instanceof Date ? expiration : null,
    armored: key.armor(),
  };
}

export interface SignatureCheck {
  signingKeyId: string;
  signedAt: Date;
}

/**
 * Verifica uma assinatura detached (armored) sobre os bytes exatos do payload.
 * Exige uma única assinatura, feita pela chave primária informada.
 */
export async function verifyDetachedSignature(
  data: Uint8Array,
  armoredSignature: string,
  armoredPublicKey: string,
  now = new Date(),
): Promise<SignatureCheck> {
  if (armoredSignature.length > MAX_SIGNATURE_ARMOR_LENGTH) {
    throw new ProtocolError('signature_too_large', 'Assinatura excede o tamanho máximo.');
  }

  let signature: openpgp.Signature;
  let key: openpgp.PublicKey;
  try {
    signature = await openpgp.readSignature({ armoredSignature });
    key = await openpgp.readKey({ armoredKey: armoredPublicKey });
  } catch {
    throw new ProtocolError('signature_malformed', 'Não foi possível ler a assinatura OpenPGP.');
  }
  if (signature.packets.length !== 1) {
    throw new ProtocolError('signature_malformed', 'Envie exatamente uma assinatura.');
  }

  const validityDate = new Date(now.getTime() + CLOCK_SKEW_MS);
  try {
    const result = await openpgp.verify({
      message: await openpgp.createMessage({ binary: data }),
      signature,
      verificationKeys: key,
      expectSigned: true,
      format: 'binary',
      date: validityDate,
    });
    const [check] = result.signatures;
    if (!check || !check.keyID.equals(key.getKeyID())) {
      throw new Error('assinatura não pertence à chave primária');
    }
    const packet = (await check.signature).packets[0];
    if (!packet?.created) throw new Error('assinatura sem data');
    return { signingKeyId: check.keyID.toHex(), signedAt: packet.created };
  } catch {
    throw new ProtocolError('signature_invalid', 'Assinatura inválida para esta chave e conteúdo.');
  }
}
