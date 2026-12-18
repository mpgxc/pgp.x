/**
 * Operações criptográficas do cliente. Este módulo é carregado sob demanda
 * (import dinâmico) para manter o OpenPGP.js fora do bundle inicial.
 *
 * A chave privada nunca sai do navegador: apenas a chave pública e assinaturas
 * são enviadas à API.
 */
import * as openpgp from 'openpgp';
import {
  type ChallengeView,
  type VerifyChallengeRequest,
  buildAuthEnvelope,
  bytesToBase64,
  encodeCanonical,
} from '@opensocial/protocol';
import { keyGenerationOptions } from '@opensocial/protocol/openpgp';

export const MIN_PASSPHRASE_LENGTH = 12;

export class WrongPassphraseError extends Error {
  override readonly name = 'WrongPassphraseError';

  constructor() {
    super('Senha incorreta para esta chave.');
  }
}

export interface GeneratedIdentity {
  armoredPrivateKey: string;
  armoredPublicKey: string;
  fingerprint: string;
}

export async function generateIdentity(nickname: string, passphrase: string): Promise<GeneratedIdentity> {
  const { privateKey, publicKey } = await openpgp.generateKey({
    ...keyGenerationOptions(nickname),
    passphrase,
    format: 'armored',
  });
  const key = await openpgp.readKey({ armoredKey: publicKey });
  return { armoredPrivateKey: privateKey, armoredPublicKey: publicKey, fingerprint: key.getFingerprint() };
}

export async function unlockPrivateKey(armoredPrivateKey: string, passphrase: string) {
  const privateKey = await openpgp.readPrivateKey({ armoredKey: armoredPrivateKey });
  try {
    return await openpgp.decryptKey({ privateKey, passphrase });
  } catch {
    throw new WrongPassphraseError();
  }
}

/** Assina os bytes canônicos do envelope `opensocial.auth` para o challenge. */
export async function signAuthChallenge(
  challenge: ChallengeView,
  privateKey: openpgp.PrivateKey,
): Promise<VerifyChallengeRequest> {
  const payload = encodeCanonical(buildAuthEnvelope(challenge));
  const signature = await openpgp.sign({
    message: await openpgp.createMessage({ binary: payload }),
    signingKeys: privateKey,
    detached: true,
    format: 'armored',
  });
  return { payload: bytesToBase64(payload), signature: signature as string };
}

/**
 * Lê um backup `.asc` de chave privada. Exige que esteja protegido por senha e
 * confere a senha antes de importar.
 */
export async function readBackup(armored: string, passphrase: string): Promise<GeneratedIdentity> {
  let privateKey: openpgp.PrivateKey;
  try {
    privateKey = await openpgp.readPrivateKey({ armoredKey: armored });
  } catch {
    throw new Error('Arquivo não contém uma chave privada OpenPGP válida.');
  }
  if (privateKey.isDecrypted()) {
    throw new Error('O backup precisa estar protegido por senha.');
  }
  await unlockPrivateKey(armored, passphrase);
  return {
    armoredPrivateKey: privateKey.armor(),
    armoredPublicKey: privateKey.toPublic().armor(),
    fingerprint: privateKey.getFingerprint(),
  };
}
