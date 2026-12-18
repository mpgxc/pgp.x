import { createApp } from './app';
import { loadConfig } from './config';
import { createDatabase } from './shared/database';

/**
 * Entrypoint do serviço "api" na Vercel (vercel.json). A Vercel não usa app.listen:
 * ela importa o app exportado por padrão e o executa como função com runtime Bun.
 * Localmente o servidor continua sendo src/index.ts.
 */
const config = loadConfig();
const db = createDatabase(config.databaseUrl);

export default createApp({ db, config });
