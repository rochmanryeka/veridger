import { serve } from '@hono/node-server';
import { loadConfig } from './config.js';
import { MemoryApiStore, PostgresApiStore, type ApiStore } from './db/store.js';
import { createApp } from './app.js';

async function bootstrap() {
  const config = loadConfig();
  let store: ApiStore;

  if (config.databaseUrl) {
    const pgStore = new PostgresApiStore(config.databaseUrl);
    try {
      await pgStore.verifyConnection();
      store = pgStore;
      console.log('[veridger-api] Connected to PostgreSQL.');
    } catch (err) {
      console.warn(
        '[veridger-api] PostgreSQL unreachable, falling back to in-memory dev store:',
        err instanceof Error ? err.message : err,
      );
      await pgStore.close().catch(() => undefined);
      store = new MemoryApiStore();
    }
  } else {
    console.log('[veridger-api] DATABASE_URL not set, running with in-memory dev store.');
    store = new MemoryApiStore();
  }

  const app = createApp({ store, config });

  serve(
    {
      fetch: app.fetch,
      port: config.port,
    },
    (info) => {
      console.log(`[veridger-api] Listening on http://localhost:${info.port} (storage=${store.kind})`);
    },
  );
}

bootstrap().catch((err) => {
  console.error('[veridger-api] Fatal startup error:', err);
  process.exit(1);
});
