import { Elysia } from 'elysia';
import { ProtocolError } from '@opensocial/protocol';
import type { Config } from './config';
import { AccountsService } from './modules/accounts/service';
import { accountsRoutes } from './modules/accounts/routes';
import { AuthService } from './modules/authentication/service';
import { authenticationRoutes } from './modules/authentication/routes';
import { type Clock, systemClock } from './shared/clock';
import type { Database } from './shared/database';
import { AppError } from './shared/errors';
import { API_SECURITY_HEADERS, RATE_LIMITED_ROUTES, clientIp, errorBody, isCrossSiteWrite, jsonError } from './shared/http';
import { FixedWindowRateLimiter } from './shared/rate-limit';
import { staticWeb } from './shared/static';

/** Limite do corpo das requisições. */
export const MAX_BODY_BYTES = 64 * 1024;

export interface AppDeps {
  db: Database;
  config: Config;
  clock?: Clock;
}

/** Raiz de composição: instancia serviços, injeta dependências e monta as rotas. */
export function createApp({ db, config, clock = systemClock }: AppDeps) {
  const auth = new AuthService({ db, clock });
  const accounts = new AccountsService({ db, clock, challenges: auth });
  const limiter = config.rateLimit ? new FixedWindowRateLimiter(config.rateLimit) : null;

  const api = new Elysia({ prefix: '/v1' })
    .onRequest(({ set }) => {
      Object.assign(set.headers, API_SECURITY_HEADERS);
    })
    .use(accountsRoutes(accounts))
    .use(authenticationRoutes(auth, { production: config.production }));

  const app = new Elysia({ serve: { maxRequestBodySize: MAX_BODY_BYTES } })
    .onRequest(({ request, server }) => {
      // Também vale quando não há Bun.serve (função na Vercel), onde maxRequestBodySize não se aplica.
      if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
        return jsonError(413, 'payload_too_large', 'Corpo da requisição acima de 64 KB.');
      }
      if (isCrossSiteWrite(request, config.allowedOrigins)) {
        return jsonError(403, 'cross_site_request', 'Requisição de origem não permitida.');
      }
      if (limiter && RATE_LIMITED_ROUTES.has(`${request.method} ${new URL(request.url).pathname}`)) {
        const retryAfter = limiter.consume(clientIp(request, server, config.trustProxy));
        if (retryAfter > 0) {
          return jsonError(429, 'too_many_requests', 'Muitas requisições. Tente novamente em instantes.', {
            'retry-after': String(retryAfter),
          });
        }
      }
    })
    .onError(({ code, error, set }) => {
      Object.assign(set.headers, API_SECURITY_HEADERS);
      if (error instanceof AppError) {
        set.status = error.status;
        return errorBody(error.code, error.message);
      }
      if (error instanceof ProtocolError) {
        set.status = error.code.startsWith('signature_') ? 401 : 400;
        return errorBody(error.code, error.message);
      }
      switch (code) {
        case 'VALIDATION':
        case 'PARSE':
          set.status = 400;
          return errorBody('validation_error', 'Requisição inválida.');
        case 'NOT_FOUND':
          set.status = 404;
          return errorBody('not_found', 'Rota não encontrada.');
        default:
          // Nunca logar corpo de requisição: pode conter material sensível.
          console.error('[api] erro inesperado', error);
          set.status = 500;
          return errorBody('internal_error', 'Erro interno.');
      }
    })
    .get('/health', async () => {
      await db`SELECT 1`;
      return { status: 'ok' };
    })
    .use(api);

  return config.webDist ? app.use(staticWeb(config.webDist)) : app;
}

export type App = ReturnType<typeof createApp>;
