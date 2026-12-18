import { ProtocolError } from './errors';

/** 3 a 20 caracteres: letras minúsculas, dígitos e `_`, começando por letra. */
export const NICKNAME_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;

export function normalizeNickname(input: string): string {
  return input.trim().replace(/^@/, '').toLowerCase();
}

export function isValidNickname(nickname: string): boolean {
  return NICKNAME_PATTERN.test(nickname);
}

export function assertNickname(nickname: string): string {
  if (!isValidNickname(nickname)) {
    throw new ProtocolError(
      'invalid_nickname',
      'Nickname deve ter de 3 a 20 caracteres (a-z, 0-9, _) e começar com letra.',
    );
  }
  return nickname;
}
