import { createApp } from './app';
import { loadConfig } from './config';
import { createDatabase } from './shared/database';

const config = loadConfig();
const db = createDatabase(config.databaseUrl);
const app = createApp({ db, config }).listen(config.port);

console.log(`[api] ouvindo em http://localhost:${app.server?.port}${config.webDist ? ' (servindo SPA)' : ''}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.stop();
    await db.close();
    process.exit(0);
  });
}
