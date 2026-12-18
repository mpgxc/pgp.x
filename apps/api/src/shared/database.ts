import { SQL } from 'bun';

/** Conexão principal ou transação: repositórios aceitam qualquer um dos dois. */
export type Database = SQL;

export function createDatabase(url: string): SQL {
  return new SQL(url, { max: 10, idleTimeout: 30 });
}

export function isUniqueViolation(error: unknown): boolean {
  return (error as { errno?: string } | null)?.errno === '23505';
}
