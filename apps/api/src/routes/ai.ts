import { Hono } from 'hono';
import { voiceParseRequestSchema } from '@veridger/shared';
import type { VoiceAiService } from '../services/voiceAiService.js';

export function createAiRoutes(voiceAiService: VoiceAiService) {
  const router = new Hono();
  const rateBuckets = new Map<string, number[]>();
  const MAX_REQUESTS_PER_MINUTE = 20;

  router.get('/status', (c) => {
    return c.json(voiceAiService.getStatus());
  });

  router.post('/parse-voice', async (c) => {
    const clientKey =
      c.req.header('Authorization') ??
      c.req.header('x-forwarded-for') ??
      'local-client';
    const now = Date.now();
    const recent = (rateBuckets.get(clientKey) ?? []).filter((ts) => now - ts < 60_000);
    if (recent.length >= MAX_REQUESTS_PER_MINUTE) {
      return c.json(
        { error: 'Terlalu banyak permintaan suara dalam 1 menit. Tunggu sebentar lalu coba lagi.' },
        429,
      );
    }
    recent.push(now);
    rateBuckets.set(clientKey, recent);

    const payload = voiceParseRequestSchema.parse(await c.req.json());
    const result = await voiceAiService.parseVoiceOrText(payload);
    return c.json(result);
  });

  return router;
}
