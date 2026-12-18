import { describe, expect, test } from 'bun:test';
import { decideMigration } from '../src/migrate-deploy';

const url = 'postgres://x';

describe('migrations no deploy', () => {
  test('produção sempre migra', () => {
    expect(decideMigration({ VERCEL_ENV: 'production', DATABASE_URL: url }).run).toBe(true);
  });

  test('produção sem DATABASE_URL falha o deploy', () => {
    expect(() => decideMigration({ VERCEL_ENV: 'production' })).toThrow('DATABASE_URL');
  });

  test('preview não migra o banco compartilhado por padrão', () => {
    expect(decideMigration({ VERCEL_ENV: 'preview', DATABASE_URL: url }).run).toBe(false);
    expect(decideMigration({ VERCEL_ENV: 'preview' }).run).toBe(false);
  });

  test('preview com banco próprio migra quando pedido', () => {
    expect(decideMigration({ VERCEL_ENV: 'preview', MIGRATE_ON_PREVIEW: 'true', DATABASE_URL: url }).run).toBe(true);
  });

  test('fora da Vercel migra', () => {
    expect(decideMigration({ DATABASE_URL: url }).run).toBe(true);
  });
});
