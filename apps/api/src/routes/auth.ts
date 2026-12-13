import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ApiConfig } from '../config.js';
import type { ApiStore } from '../db/store.js';
import { exchangeGooglePkceCode, verifyGoogleIdToken } from '../auth/google.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_DAYS,
  generateRefreshToken,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from '../auth/tokens.js';

const googleExchangeSchema = z.object({
  code: z.string().min(4),
  codeVerifier: z.string().min(20),
  redirectUri: z.string().url().or(z.string().startsWith('veridger://')),
  deviceId: z.string().min(4).max(128).default('web-device'),
});

const googleIdTokenSchema = z.object({
  idToken: z.string().min(20),
  deviceId: z.string().min(4).max(128).default('web-device'),
});

const devLoginSchema = z.object({
  email: z.string().email().default('demo@veridger.app'),
  name: z.string().min(1).max(80).default('Pengguna Veridger'),
  deviceId: z.string().min(4).max(128).default('dev-device'),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(16),
  deviceId: z.string().min(4).max(128).optional(),
});

async function issueSession(
  store: ApiStore,
  config: ApiConfig,
  user: { id: string; email: string; name: string; avatarUrl: string | null },
  deviceId: string,
) {
  const accessToken = await signAccessToken(user, config.jwtSecret);
  const rawRefresh = generateRefreshToken();
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  await store.saveRefreshToken({
    id: crypto.randomUUID(),
    userId: user.id,
    tokenHash: hashToken(rawRefresh),
    deviceId,
    expiresAt,
    revokedAt: null,
  });

  return {
    accessToken,
    refreshToken: rawRefresh,
    expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    user,
  };
}

function isEmailAllowed(email: string, config: ApiConfig): boolean {
  if (config.allowedEmails.length === 0) return true;
  return config.allowedEmails.includes(email.trim().toLowerCase());
}

const FORBIDDEN_ACCOUNT_MSG =
  'Akun Google ini tidak memiliki izin akses ke Veridger. Gunakan akun pemilik yang terdaftar.';

export function createAuthRoutes(store: ApiStore, config: ApiConfig) {
  const router = new Hono();

  router.get('/config', (c) => {
    return c.json({
      googleOAuthConfigured: Boolean(config.googleClientId && config.googleClientSecret),
      googleClientId: config.googleClientId || null,
      devAuthEnabled: config.enableDevAuth,
      restrictedAccess: config.allowedEmails.length > 0,
    });
  });

  router.post('/google/exchange', async (c) => {
    const body = googleExchangeSchema.parse(await c.req.json());
    const identity = await exchangeGooglePkceCode(
      {
        code: body.code,
        codeVerifier: body.codeVerifier,
        redirectUri: body.redirectUri,
      },
      config,
    );
    if (!isEmailAllowed(identity.email, config)) {
      return c.json({ error: FORBIDDEN_ACCOUNT_MSG }, 403);
    }
    const user = await store.upsertGoogleUser(identity);
    const session = await issueSession(store, config, user, body.deviceId);
    return c.json(session);
  });

  router.post('/google/id-token', async (c) => {
    const body = googleIdTokenSchema.parse(await c.req.json());
    const identity = await verifyGoogleIdToken(body.idToken, config);
    if (!isEmailAllowed(identity.email, config)) {
      return c.json({ error: FORBIDDEN_ACCOUNT_MSG }, 403);
    }
    const user = await store.upsertGoogleUser(identity);
    const session = await issueSession(store, config, user, body.deviceId);
    return c.json(session);
  });

  router.post('/dev-login', async (c) => {
    if (!config.enableDevAuth) {
      return c.json({ error: 'Dev auth dinonaktifkan pada environment ini.' }, 403);
    }
    const raw = await c.req.json().catch(() => ({}));
    const body = devLoginSchema.parse(raw);
    if (!isEmailAllowed(body.email, config)) {
      return c.json({ error: FORBIDDEN_ACCOUNT_MSG }, 403);
    }
    const user = await store.upsertGoogleUser({
      googleSub: `dev:${body.email.toLowerCase()}`,
      email: body.email,
      name: body.name,
      avatarUrl: null,
    });
    const session = await issueSession(store, config, user, body.deviceId);
    return c.json(session);
  });

  router.post('/refresh', async (c) => {
    const body = refreshSchema.parse(await c.req.json());
    const stored = await store.findRefreshTokenByHash(hashToken(body.refreshToken));
    if (!stored || stored.revokedAt || new Date(stored.expiresAt).getTime() <= Date.now()) {
      return c.json({ error: 'Refresh token tidak valid atau sudah kedaluwarsa.' }, 401);
    }

    const user = await store.getUserById(stored.userId);
    if (!user) {
      return c.json({ error: 'Pengguna tidak ditemukan.' }, 401);
    }
    if (!isEmailAllowed(user.email, config)) {
      await store.revokeRefreshToken(stored.id);
      return c.json({ error: FORBIDDEN_ACCOUNT_MSG }, 403);
    }

    await store.revokeRefreshToken(stored.id);
    const nextSession = await issueSession(store, config, user, body.deviceId ?? stored.deviceId);
    return c.json(nextSession);
  });

  router.post('/logout', async (c) => {
    const raw = await c.req.json().catch(() => ({}));
    if (typeof raw?.refreshToken === 'string' && raw.refreshToken.length >= 16) {
      const stored = await store.findRefreshTokenByHash(hashToken(raw.refreshToken));
      if (stored && !stored.revokedAt) {
        await store.revokeRefreshToken(stored.id);
      }
    }
    return c.json({ ok: true });
  });

  router.get('/me', async (c) => {
    const authHeader = c.req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ error: 'Unauthorized' }, 401);
    }
    try {
      const verified = await verifyAccessToken(authHeader.slice(7), config.jwtSecret);
      const user = await store.getUserById(verified.userId);
      if (!user) return c.json({ error: 'Pengguna tidak ditemukan' }, 401);
      if (!isEmailAllowed(user.email, config)) {
        return c.json({ error: FORBIDDEN_ACCOUNT_MSG }, 403);
      }
      return c.json({ user });
    } catch {
      return c.json({ error: 'Token tidak valid atau kedaluwarsa' }, 401);
    }
  });

  return router;
}
