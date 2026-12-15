import { Hono, type Context } from 'hono';
import { receiptParseRequestSchema, voiceParseRequestSchema } from '@veridger/shared';
import type { ApiConfig } from '../config.js';
import { verifyAccessToken } from '../auth/tokens.js';
import type { VoiceAiService } from '../services/voiceAiService.js';

export function createAiRoutes(voiceAiService: VoiceAiService, config: ApiConfig) {
  const router = new Hono();
  const rateBuckets = new Map<string, number[]>();
  const MAX_REQUESTS_PER_MINUTE = 20;

  async function guardAiRequest(c: Context): Promise<Response | null> {
    let authedUserKey: string | null = null;
    if (config.requireAuthForAi) {
      const authHeader = c.req.header('Authorization');
      if (!authHeader?.startsWith('Bearer ')) {
        return c.json({ error: 'Silakan masuk dengan akun Google terlebih dahulu.' }, 401);
      }
      try {
        const claims = await verifyAccessToken(authHeader.slice(7), config.jwtSecret);
        if (
          config.allowedEmails.length > 0 &&
          !config.allowedEmails.includes(claims.email.trim().toLowerCase())
        ) {
          return c.json({ error: 'Akun ini tidak diizinkan menggunakan layanan AI Veridger.' }, 403);
        }
        authedUserKey = claims.userId;
      } catch {
        return c.json({ error: 'Sesi login tidak valid atau kedaluwarsa.' }, 401);
      }
    }

    const clientKey =
      authedUserKey ??
      c.req.header('Authorization') ??
      c.req.header('x-forwarded-for') ??
      'local-client';
    const now = Date.now();
    const recent = (rateBuckets.get(clientKey) ?? []).filter((ts) => now - ts < 60_000);
    if (recent.length >= MAX_REQUESTS_PER_MINUTE) {
      return c.json(
        { error: 'Terlalu banyak permintaan AI dalam 1 menit. Tunggu sebentar lalu coba lagi.' },
        429,
      );
    }
    recent.push(now);
    rateBuckets.set(clientKey, recent);
    return null;
  }

  router.get('/status', (c) => {
    return c.json(voiceAiService.getStatus());
  });

  router.post('/parse-voice', async (c) => {
    const blocked = await guardAiRequest(c);
    if (blocked) return blocked;

    const payload = voiceParseRequestSchema.parse(await c.req.json());
    const result = await voiceAiService.parseVoiceOrText(payload);
    return c.json(result);
  });

  router.post('/parse-receipt', async (c) => {
    const blocked = await guardAiRequest(c);
    if (blocked) return blocked;

    const payload = receiptParseRequestSchema.parse(await c.req.json());
    const result = await voiceAiService.parseReceipt(payload);
    return c.json(result);
  });

  return router;
}
