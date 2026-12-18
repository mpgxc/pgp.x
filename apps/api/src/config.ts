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
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL não configurada');

  const port = Number(env.PORT ?? 3000);
  const allowedOrigins = (env.APP_ORIGIN ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const dist = resolve(env.WEB_DIST ?? resolve(import.meta.dir, '../../web/dist'));

  return {
    databaseUrl,
    port,
    allowedOrigins,
    production,
    webDist: production && existsSync(resolve(dist, 'index.html')) ? dist : null,
  };
}
