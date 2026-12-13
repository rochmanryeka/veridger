import { loadConfig } from '../../apps/api/dist/config.js';
import { MemoryApiStore, PostgresApiStore } from '../../apps/api/dist/db/store.js';
import { createApp } from '../../apps/api/dist/app.js';

let cachedAppPromise = null;

async function getApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const config = loadConfig(process.env);
      let store;

      if (config.databaseUrl) {
        const pgStore = new PostgresApiStore(config.databaseUrl);
        try {
          await pgStore.verifyConnection();
          store = pgStore;
        } catch (err) {
          console.warn(
            '[veridger-api] PostgreSQL unreachable in Netlify Function, falling back to memory store:',
            err instanceof Error ? err.message : err,
          );
          await pgStore.close().catch(() => undefined);
          store = new MemoryApiStore();
        }
      } else {
        store = new MemoryApiStore();
      }

      return createApp({ store, config });
    })();
  }

  return cachedAppPromise;
}

export default async (request) => {
  const app = await getApp();
  return app.fetch(request);
};

export const config = {
  path: ['/api/*', '/health'],
};
