import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { ZodError } from 'zod';
import type { ApiConfig } from './config.js';
import type { ApiStore } from './db/store.js';
import { createAuthRoutes } from './routes/auth.js';
import { createSyncRoutes } from './routes/sync.js';
import { createAiRoutes } from './routes/ai.js';
import { VoiceAiService, type GeminiInteractionRunner } from './services/voiceAiService.js';

export interface CreateAppOptions {
  store: ApiStore;
  config: ApiConfig;
  geminiRunner?: GeminiInteractionRunner;
}

export function createApp({ store, config, geminiRunner }: CreateAppOptions) {
  const app = new Hono();
  const voiceAiService = new VoiceAiService(config, geminiRunner);

  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return '';
        if (config.corsOrigins.includes(origin)) {
          return origin;
        }
        // Allow Tauri 2.0 WebView origins seamlessly
        if (origin === 'tauri://localhost' || origin === 'http://tauri.localhost' || origin === 'https://tauri.localhost') {
          return origin;
        }
        return null;
      },
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
      credentials: true,
    }),
  );

  app.onError((err, c) => {
    if (err instanceof ZodError) {
      return c.json(
        {
          error: 'Validasi data gagal',
          details: err.flatten(),
        },
        400,
      );
    }
    console.error('[veridger-api] Unhandled error:', err);
    const message =
      config.nodeEnv === 'production'
        ? 'Terjadi kesalahan pada server.'
        : err.message || 'Terjadi kesalahan pada server.';
    return c.json({ error: message }, 500);
  });

  const healthHandler = (c: { json: (data: unknown) => Response }) =>
    c.json({
      status: 'ok',
      service: 'veridger-api',
      storage: store.kind,
      ai: voiceAiService.getStatus(),
      timestamp: new Date().toISOString(),
    });

  app.get('/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  app.route('/api/v1/auth', createAuthRoutes(store, config));
  app.route('/api/v1/sync', createSyncRoutes(store, config));
  app.route('/api/v1/ai', createAiRoutes(voiceAiService, config));

  return app;
}
