import { describe, expect, test } from 'bun:test';
import { deployDatabaseUrl } from '../src/migrate-deploy';

describe('migrations no deploy', () => {
  test('usa a DATABASE_URL de qualquer ambiente, preview incluído', () => {
    expect(deployDatabaseUrl({ VERCEL_ENV: 'production', DATABASE_URL: 'postgres://prod' })).toBe('postgres://prod');
    expect(deployDatabaseUrl({ VERCEL_ENV: 'preview', DATABASE_URL: 'postgres://preview' })).toBe('postgres://preview');
  });

  test('sem DATABASE_URL o deploy falha', () => {
    expect(() => deployDatabaseUrl({ VERCEL_ENV: 'preview' })).toThrow('DATABASE_URL não configurada para o deploy (preview)');
    expect(() => deployDatabaseUrl({})).toThrow('DATABASE_URL');
  });
});
