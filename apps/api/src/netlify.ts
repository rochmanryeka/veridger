import { loadConfig } from './config.js';
import { MemoryApiStore, PostgresApiStore, type ApiStore } from './db/store.js';
import { createApp } from './app.js';

let cachedAppPromise: Promise<ReturnType<typeof createApp>> | null = null;

async function getApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const config = loadConfig(process.env);
      let store: ApiStore;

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

export async function handleNetlifyRequest(request: Request): Promise<Response> {
  const app = await getApp();
  return app.fetch(request);
}
