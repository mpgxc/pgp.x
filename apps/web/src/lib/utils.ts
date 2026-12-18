import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Baixa um conteúdo de texto como arquivo, sem enviar nada à rede. */
export function downloadText(filename: string, content: string, type = 'application/pgp-keys') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatDate(iso: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(iso));
}

export function backupFilename(nickname: string, fingerprint: string) {
  return `opensocial-${nickname}-${fingerprint.slice(-16)}.private.asc`;
}

export function publicKeyFilename(nickname: string, fingerprint: string) {
  return `opensocial-${nickname}-${fingerprint.slice(-16)}.public.asc`;
}

/** Nome legível do algoritmo registrado pela API. */
export function describeAlgorithm(algorithm: string) {
  return algorithm === 'eddsaLegacy/ed25519Legacy' ? 'Ed25519 · OpenPGP v4' : algorithm;
}
