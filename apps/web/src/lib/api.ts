import type {
  AccountKeysView,
  ApiErrorBody,
  ChallengeView,
  CreateAccountRequest,
  CreateAccountResponse,
  PublicProfileView,
  SessionView,
  VerifyChallengeRequest,
} from '@opensocial/protocol';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'network_error', 'Não foi possível falar com o servidor.');
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (data as ApiErrorBody | null)?.error;
    throw new ApiError(response.status, error?.code ?? 'unknown_error', error?.message ?? 'Erro inesperado.');
  }
  return data as T;
}

const path = (nickname: string) => encodeURIComponent(nickname);

export const api = {
  createAccount: (input: CreateAccountRequest) => request<CreateAccountResponse>('POST', '/v1/accounts', input),
  requestChallenge: (nickname: string) => request<ChallengeView>('POST', '/v1/auth/challenges', { nickname }),
  verify: (input: VerifyChallengeRequest) => request<SessionView>('POST', '/v1/auth/verify', input),
  session: () => request<SessionView>('GET', '/v1/auth/session'),
  logout: () => request<void>('POST', '/v1/auth/logout'),
  profile: (nickname: string) => request<PublicProfileView>('GET', `/v1/accounts/${path(nickname)}`),
  keys: (nickname: string) => request<AccountKeysView>('GET', `/v1/accounts/${path(nickname)}/keys`),
};
