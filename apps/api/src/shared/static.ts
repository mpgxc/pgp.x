import { Elysia } from 'elysia';
import { resolve, sep } from 'node:path';
import { WEB_SECURITY_HEADERS } from './http';

/**
 * Serve o build da SPA na mesma origem da API, com fallback para index.html.
 * Rotas /v1/* nunca caem no fallback.
 */
export function staticWeb(dist: string) {
  const root = resolve(dist);
  const index = Bun.file(resolve(root, 'index.html'));

  return new Elysia().get('/*', async ({ path }) => {
    if (path.startsWith('/v1/') || path === '/v1') {
      return new Response('{"error":{"code":"not_found","message":"Rota não encontrada."}}', {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    }
    const target = resolve(root, `.${decodeURIComponent(path)}`);
    if (target.startsWith(root + sep)) {
      const file = Bun.file(target);
      if (await file.exists()) {
        const immutable = path.startsWith('/assets/');
        return new Response(file, {
          headers: {
            ...WEB_SECURITY_HEADERS,
            'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
          },
        });
      }
    }
    return new Response(index, { headers: { ...WEB_SECURITY_HEADERS, 'cache-control': 'no-cache' } });
  });
}
