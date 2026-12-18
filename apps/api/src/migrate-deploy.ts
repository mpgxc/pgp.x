import { migrate } from './migrate';
import { createDatabase } from './shared/database';

export type MigrationDecision = { run: true; reason: string } | { run: false; reason: string };

/**
 * Decide se o build do deploy aplica as migrations.
 *
 * - Produção: sempre; sem DATABASE_URL o deploy falha.
 * - Preview: só com MIGRATE_ON_PREVIEW=true, para quando o preview tem banco próprio
 *   (por exemplo, um branch do Neon). Sem isso, a migration de um PR ainda não aprovado
 *   rodaria no banco compartilhado com a produção.
 * - Fora da Vercel (CI, servidor próprio): sempre.
 */
export function decideMigration(env: Record<string, string | undefined>): MigrationDecision {
  const target = env.VERCEL_ENV;
  if (target === 'preview' && env.MIGRATE_ON_PREVIEW !== 'true') {
    return { run: false, reason: 'preview sem MIGRATE_ON_PREVIEW=true: migrations não aplicadas' };
  }
  if (!env.DATABASE_URL) {
    throw new Error(`DATABASE_URL não configurada para o deploy${target ? ` (${target})` : ''}`);
  }
  return { run: true, reason: target ? `deploy ${target}` : 'deploy' };
}

if (import.meta.main) {
  const decision = decideMigration(process.env);
  if (!decision.run) {
    console.log(`[migrate] ${decision.reason}`);
  } else {
    const db = createDatabase(process.env.DATABASE_URL!);
    try {
      const applied = await migrate(db);
      console.log(
        `[migrate] ${decision.reason}: ${applied.length ? `aplicadas ${applied.join(', ')}` : 'banco já está atualizado'}`,
      );
    } finally {
      await db.close();
    }
  }
}
