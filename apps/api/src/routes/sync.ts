import { Hono } from 'hono';
import { syncPushRequestSchema } from '@veridger/shared';
import type { ApiConfig } from '../config.js';
import type { ApiStore } from '../db/store.js';
import { verifyAccessToken } from '../auth/tokens.js';

export function createSyncRoutes(store: ApiStore, config: ApiConfig) {
  const router = new Hono<{ Variables: { userId: string } }>();

  router.use('*', async (c, next) => {
    const authHeader = c.req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ error: 'Token otorisasi diperlukan untuk sinkronisasi.' }, 401);
    }
    try {
      const verified = await verifyAccessToken(authHeader.slice(7), config.jwtSecret);
      if (
        config.allowedEmails.length > 0 &&
        !config.allowedEmails.includes(verified.email.trim().toLowerCase())
      ) {
        return c.json({ error: 'Akun ini tidak memiliki izin akses sinkronisasi.' }, 403);
      }
      c.set('userId', verified.userId);
      await next();
    } catch {
      return c.json({ error: 'Token akses tidak valid atau kedaluwarsa.' }, 401);
    }
  });

  router.post('/push', async (c) => {
    const userId = c.get('userId');
    const body = syncPushRequestSchema.parse(await c.req.json());
    const result = await store.processSyncPush(userId, body.deviceId, body.operations);
    return c.json(result);
  });

  router.get('/pull', async (c) => {
    const userId = c.get('userId');
    const cursorRaw = c.req.query('cursor') ?? '0';
    const limitRaw = c.req.query('limit') ?? '200';
    const cursor = Math.max(0, Number.parseInt(cursorRaw, 10) || 0);
    const limit = Math.min(500, Math.max(1, Number.parseInt(limitRaw, 10) || 200));
    const result = await store.pullSyncChanges(userId, cursor, limit);
    return c.json(result);
  });

  router.get('/status', async (c) => {
    const userId = c.get('userId');
    const status = await store.getSyncStatus(userId);
    return c.json(status);
  });

  return router;
}
