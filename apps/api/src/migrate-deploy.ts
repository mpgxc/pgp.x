import { migrate } from './migrate';
import { createDatabase } from './shared/database';

/**
 * Migrations do build de deploy (buildCommand do serviço api na Vercel).
 *
 * Roda em todo deploy (produção e preview) e falha o build se faltar DATABASE_URL ou se uma
 * migration falhar, para o código novo nunca subir contra um schema antigo.
 */
export function deployDatabaseUrl(env: Record<string, string | undefined>): string {
  if (!env.DATABASE_URL) {
    const target = env.VERCEL_ENV;
    throw new Error(`DATABASE_URL não configurada para o deploy${target ? ` (${target})` : ''}`);
  }
  return env.DATABASE_URL;
}

if (import.meta.main) {
  const target = process.env.VERCEL_ENV ?? 'local';
  const db = createDatabase(deployDatabaseUrl(process.env));
  try {
    const applied = await migrate(db);
    console.log(`[migrate] deploy ${target}: ${applied.length ? `aplicadas ${applied.join(', ')}` : 'banco já está atualizado'}`);
  } finally {
    await db.close();
  }
}
