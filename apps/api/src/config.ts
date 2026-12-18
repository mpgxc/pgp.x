import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export interface Config {
  databaseUrl: string;
  port: number;
  /** Origens aceitas em requisições que alteram estado (checagem CSRF). */
  allowedOrigins: string[];
  production: boolean;
  /** Build da SPA servido pela API em produção (mesma origem). */
  webDist: string | null;
  /** Limite por IP nas rotas públicas que gravam no banco; null desliga. */
  rateLimit: { windowMs: number; max: number } | null;
  /** Usa X-Forwarded-For para identificar o cliente (só atrás de proxy confiável). */
  trustProxy: boolean;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não configurada');

  const port = Number(env.PORT ?? 3000);
  // Na Vercel cada deploy tem a própria URL (preview, branch, produção): todas são a mesma origem
  // da SPA, porque web e api ficam no mesmo domínio via rewrites.
  const onVercel = env.VERCEL === '1';
  const vercelOrigins = onVercel
    ? [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]
        .filter((host): host is string => !!host)
        .map((host) => `https://${host}`)
    : [];
  const allowedOrigins = [
    ...(env.APP_ORIGIN ?? (onVercel ? '' : 'http://localhost:5173')).split(','),
    ...vercelOrigins,
  ]
    .map((origin) => origin.trim())
    .filter((origin, i, all) => origin && all.indexOf(origin) === i);
  const perMinute = Number(env.RATE_LIMIT_PER_MINUTE ?? 20);
  const dist = resolve(env.WEB_DIST ?? resolve(import.meta.dir, '../../web/dist'));

  return {
    databaseUrl,
    port,
    allowedOrigins,
    production,
    // Na Vercel o serviço "web" entrega a SPA pela CDN; a API só responde /v1 e /health.
    webDist: production && !onVercel && existsSync(resolve(dist, 'index.html')) ? dist : null,
    rateLimit: perMinute > 0 ? { windowMs: 60_000, max: perMinute } : null,
    // A Vercel sobrescreve X-Forwarded-For com o IP real do cliente (não aceita valor externo).
    trustProxy: env.TRUST_PROXY === 'true' || onVercel,
  };
}
