import { loadConfig } from './config.js';
import { NetlifyBlobsApiStore } from './db/blobsStore.js';
import { MemoryApiStore, PostgresApiStore, type ApiStore } from './db/store.js';
import { createApp } from './app.js';

let cachedAppPromise: Promise<ReturnType<typeof createApp>> | null = null;

async function createNetlifyStore(databaseUrl: string): Promise<ApiStore> {
  if (databaseUrl) {
    const pgStore = new PostgresApiStore(databaseUrl);
    try {
      await pgStore.verifyConnection();
      return pgStore;
    } catch (err) {
      console.warn(
        '[veridger-api] PostgreSQL unreachable in Netlify Function, trying Netlify Blobs:',
        err instanceof Error ? err.message : err,
      );
      await pgStore.close().catch(() => undefined);
    }
  }

  try {
    const blobsStore = new NetlifyBlobsApiStore({ context: process.env.CONTEXT });
    await blobsStore.verifyAccess();
    return blobsStore;
  } catch (err) {
    console.warn(
      '[veridger-api] Netlify Blobs unavailable, falling back to memory store:',
      err instanceof Error ? err.message : err,
    );
    return new MemoryApiStore();
  }
}

async function getApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const config = loadConfig(process.env);
      const store = await createNetlifyStore(config.databaseUrl);
      return createApp({ store, config });
    })();
  }

  return cachedAppPromise;
}

export async function handleNetlifyRequest(request: Request): Promise<Response> {
  const app = await getApp();
  return app.fetch(request);
}
