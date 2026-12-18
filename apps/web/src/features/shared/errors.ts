import { ApiError } from '@/lib/api';

/** Mensagens amigáveis para os códigos de erro da API. */
const MESSAGES: Record<string, string> = {
  nickname_taken: 'Este nickname já está em uso.',
  invalid_nickname: 'Nickname inválido.',
  key_already_registered: 'Esta chave já está registrada em outra conta.',
  account_not_found: 'Conta não encontrada.',
  account_expired: 'O cadastro expirou antes da ativação. Crie a identidade novamente.',
  challenge_expired: 'O desafio expirou. Tente novamente.',
  signature_invalid: 'A assinatura não confere com a chave registrada.',
  network_error: 'Não foi possível falar com o servidor.',
  too_many_requests: 'Muitas tentativas seguidas. Aguarde um minuto e tente de novo.',
  too_many_challenges: 'Muitas tentativas para esta conta. Aguarde alguns minutos.',
};

export function describeError(error: unknown): string {
  if (error instanceof ApiError) return MESSAGES[error.code] ?? error.message;
  if (error instanceof Error) return error.message;
  return 'Erro inesperado.';
}

export function errorCode(error: unknown): string | undefined {
  return error instanceof ApiError ? error.code : undefined;
}
