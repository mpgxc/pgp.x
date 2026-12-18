import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Database } from './shared/database';
import { createDatabase } from './shared/database';

export const MIGRATIONS_DIR = join(import.meta.dir, '..', 'migrations');
const LOCK_ID = 7_310_001;

/**
 * Aplica migrations `NNNN_nome.sql` em ordem, cada uma em sua transação.
 * Um advisory lock impede execuções concorrentes.
 */
export async function migrate(db: Database, dir = MIGRATIONS_DIR): Promise<string[]> {
  const files = (await readdir(dir)).filter((file) => /^\d{4}_.+\.sql$/.test(file)).sort();
  const applied: string[] = [];

  await db.unsafe(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  await db.reserve().then(async (conn) => {
    try {
      await conn`SELECT pg_advisory_lock(${LOCK_ID})`;
      const rows: { version: string }[] = await conn`SELECT version FROM schema_migrations`;
      const done = new Set(rows.map((row) => row.version));
      for (const file of files) {
        if (done.has(file)) continue;
        const content = await Bun.file(join(dir, file)).text();
        await conn.begin(async (tx) => {
          await tx.unsafe(content);
          await tx`INSERT INTO schema_migrations (version) VALUES (${file})`;
        });
        applied.push(file);
      }
    } finally {
      await conn`SELECT pg_advisory_unlock(${LOCK_ID})`;
      conn.release();
    }
  });
  return applied;
}

if (import.meta.main) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL não configurada');
  const db = createDatabase(url);
  const applied = await migrate(db);
  console.log(applied.length ? `migrations aplicadas: ${applied.join(', ')}` : 'banco já está atualizado');
  await db.close();
}
