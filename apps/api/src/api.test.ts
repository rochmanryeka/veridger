import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { NetlifyBlobsApiStore, type BlobKvStore } from './db/blobsStore.js';
import { MemoryApiStore } from './db/store.js';

describe('@veridger/api HTTP integration', () => {
  const config = loadConfig({
    NODE_ENV: 'test',
    JWT_SECRET: 'test-secret-veridger-at-least-32-characters-long',
    ENABLE_DEV_AUTH: 'true',
    GEMINI_MODEL: 'gemini-3.5-flash-lite',
  });

  it('handles dev auth, token refresh, idempotent sync push, LWW conflict, and delta pull', async () => {
    const store = new MemoryApiStore();
    const app = createApp({ store, config });

    // 1. Health check
    const healthRes = await app.request('/health');
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe('ok');

    // 2. Dev login
    const loginRes = await app.request('/api/v1/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'user@veridger.app', name: 'Rochman', deviceId: 'device-a' }),
    });
    expect(loginRes.status).toBe(200);
    const session = await loginRes.json();
    expect(session.accessToken).toBeTruthy();
    expect(session.refreshToken).toBeTruthy();

    // 3. Refresh token rotation
    const refreshRes = await app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken, deviceId: 'device-a' }),
    });
    expect(refreshRes.status).toBe(200);
    const nextSession = await refreshRes.json();
    expect(nextSession.refreshToken).not.toBe(session.refreshToken);

    // Old refresh token is now revoked
    const reuseRes = await app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });
    expect(reuseRes.status).toBe(401);

    // 4. Sync push (wallet + transaction)
    const opWallet = crypto.randomUUID();
    const opTx = crypto.randomUUID();
    const walletId = crypto.randomUUID();
    const txId = crypto.randomUUID();
    const t1 = '2026-12-13T10:00:00.000Z';

    const pushBody = {
      deviceId: 'device-a',
      operations: [
        {
          operationId: opWallet,
          entityType: 'wallets',
          entityId: walletId,
          action: 'upsert',
          clientTimestamp: t1,
          payload: {
            id: walletId,
            name: 'Dompet Tunai',
            type: 'cash',
            initialBalance: 500000,
            currency: 'IDR',
            includeInTotal: true,
            isArchived: false,
            icon: 'wallet',
            sortOrder: 0,
            createdAt: t1,
            updatedAt: t1,
            deletedAt: null,
          },
        },
        {
          operationId: opTx,
          entityType: 'transactions',
          entityId: txId,
          action: 'upsert',
          clientTimestamp: t1,
          payload: {
            id: txId,
            type: 'expense',
            amount: 10000,
            walletId,
            toWalletId: null,
            adminFee: 0,
            categoryId: 'cat-exp-food',
            note: 'Beli nasi padang',
            occurredAt: t1,
            source: 'voice',
            createdAt: t1,
            updatedAt: t1,
            deletedAt: null,
          },
        },
      ],
    };

    const pushRes = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nextSession.accessToken}`,
      },
      body: JSON.stringify(pushBody),
    });
    expect(pushRes.status).toBe(200);
    const pushJson = await pushRes.json();
    expect(pushJson.results.every((r: { status: string }) => r.status === 'accepted')).toBe(true);

    // 5. Idempotent replay of exact same operationIds
    const replayRes = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nextSession.accessToken}`,
      },
      body: JSON.stringify(pushBody),
    });
    const replayJson = await replayRes.json();
    expect(replayJson.results.every((r: { status: string }) => r.status === 'duplicate')).toBe(true);

    // 6. Stale update returns conflict (LWW)
    const staleRes = await app.request('/api/v1/sync/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nextSession.accessToken}`,
      },
      body: JSON.stringify({
        deviceId: 'device-b',
        operations: [
          {
            operationId: crypto.randomUUID(),
            entityType: 'transactions',
            entityId: txId,
            action: 'upsert',
            clientTimestamp: '2026-12-12T10:00:00.000Z',
            payload: {
              ...pushBody.operations[1].payload,
              amount: 99999,
              updatedAt: '2026-12-12T10:00:00.000Z',
            },
          },
        ],
      }),
    });
    const staleJson = await staleRes.json();
    expect(staleJson.results[0].status).toBe('conflict');

    // 7. Delta pull from cursor 0
    const pullRes = await app.request('/api/v1/sync/pull?cursor=0', {
      headers: { Authorization: `Bearer ${nextSession.accessToken}` },
    });
    expect(pullRes.status).toBe(200);
    const pullJson = await pullRes.json();
    expect(pullJson.changes.wallets).toHaveLength(1);
    expect(pullJson.changes.transactions).toHaveLength(1);
    expect(pullJson.changes.transactions[0].amount).toBe(10000);
    expect(pullJson.nextCursor).toBeGreaterThan(0);
  });

  it('parses voice via mocked Gemini Interactions runner and falls back locally when no key', async () => {
    const store = new MemoryApiStore();
    const mockedApp = createApp({
      store,
      config,
      geminiRunner: async ({ model }) => {
        expect(model).toBe('gemini-3.5-flash-lite');
        return JSON.stringify({
          transcript: 'hari ini beli nasi padang 10rb dan kemarin beli mie ayam 24rb',
          items: [
            {
              type: 'expense',
              amount: 10000,
              dateOffsetDays: 0,
              categoryName: 'Makan & Minum',
              note: 'Beli nasi padang',
              confidence: 0.96,
            },
            {
              type: 'expense',
              amount: 24000,
              dateOffsetDays: -1,
              categoryName: 'Makan & Minum',
              note: 'Beli mie ayam',
              confidence: 0.94,
            },
          ],
        });
      },
    });

    const aiRes = await mockedApp.request('/api/v1/ai/parse-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: Buffer.from('fake-audio').toString('base64'),
        mimeType: 'audio/webm',
        referenceIso: '2026-12-13T13:00:00+07:00',
        wallets: [{ id: 'w-1', name: 'Dompet Tunai', type: 'cash' }],
        categories: [{ id: 'cat-exp-food', name: 'Makan & Minum', type: 'expense' }],
      }),
    });
    expect(aiRes.status).toBe(200);
    const aiJson = await aiRes.json();
    expect(aiJson.engine).toBe('gemini');
    expect(aiJson.model).toBe('gemini-3.5-flash-lite');
    expect(aiJson.items).toHaveLength(2);
    expect(aiJson.items[0].amount).toBe(10000);
    expect(aiJson.items[1].amount).toBe(24000);
    expect(aiJson.items[1].dateLabel).toBe('Kemarin');

    // Local fallback when no Gemini key configured
    const fallbackApp = createApp({ store, config });
    const fbRes = await fallbackApp.request('/api/v1/ai/parse-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'kemarin beli mie ayam 24rb',
        referenceIso: '2026-12-13T13:00:00+07:00',
        wallets: [{ id: 'w-1', name: 'Dompet Tunai', type: 'cash' }],
        categories: [{ id: 'cat-exp-food', name: 'Makan & Minum', type: 'expense' }],
      }),
    });
    expect(fbRes.status).toBe(200);
    const fbJson = await fbRes.json();
    expect(fbJson.engine).toBe('local');
    expect(fbJson.items[0].amount).toBe(24000);
  });

  it('enforces ALLOWED_EMAILS single-owner allowlist and AI JWT auth guard', async () => {
    const store = new MemoryApiStore();
    const lockedConfig = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-veridger-at-least-32-characters-long',
      ENABLE_DEV_AUTH: 'true',
      ALLOWED_EMAILS: 'rochman.ryeka@gmail.com',
      REQUIRE_AUTH_FOR_AI: 'true',
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
    });
    const app = createApp({ store, config: lockedConfig });

    // Unauthorized email is rejected with 403
    const deniedRes = await app.request('/api/v1/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'other@example.com', name: 'Other', deviceId: 'dev-x' }),
    });
    expect(deniedRes.status).toBe(403);

    // Owner email succeeds
    const ownerRes = await app.request('/api/v1/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'Rochman.Ryeka@gmail.com', name: 'Rochman', deviceId: 'dev-owner' }),
    });
    expect(ownerRes.status).toBe(200);
    const ownerSession = await ownerRes.json();

    // AI endpoint rejects unauthenticated calls with 401
    const unauthAiRes = await app.request('/api/v1/ai/parse-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'beli kopi 15rb',
        referenceIso: '2026-12-13T13:00:00+07:00',
        wallets: [],
        categories: [],
      }),
    });
    expect(unauthAiRes.status).toBe(401);

    // AI endpoint accepts authenticated owner
    const authAiRes = await app.request('/api/v1/ai/parse-voice', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerSession.accessToken}`,
      },
      body: JSON.stringify({
        text: 'beli kopi 15rb',
        referenceIso: '2026-12-13T13:00:00+07:00',
        wallets: [{ id: 'w-1', name: 'Tunai', type: 'cash' }],
        categories: [{ id: 'cat-exp-food', name: 'Makan & Minum', type: 'expense' }],
      }),
    });
    expect(authAiRes.status).toBe(200);
  });

  it('persists users, refresh tokens, and synced data across cold starts with NetlifyBlobsApiStore', async () => {
    // Simulated durable Netlify Blobs backing store that survives function cold starts
    const kv = new Map<string, { value: string; etag: string }>();
    let etagCounter = 0;
    const mockBlobs: BlobKvStore = {
      async get(key, options) {
        const entry = kv.get(key);
        if (!entry) return null;
        return options?.type === 'json' ? JSON.parse(entry.value) : entry.value;
      },
      async getWithMetadata(key, options) {
        const entry = kv.get(key);
        if (!entry) return null;
        return {
          data: options?.type === 'json' ? JSON.parse(entry.value) : entry.value,
          etag: entry.etag,
          metadata: {},
        };
      },
      async setJSON(key, value, options) {
        const existing = kv.get(key);
        if (options?.onlyIfNew && existing) {
          return { modified: false };
        }
        if (options?.onlyIfMatch && existing?.etag !== options.onlyIfMatch) {
          return { modified: false };
        }
        const etag = `etag-${++etagCounter}`;
        kv.set(key, { value: JSON.stringify(value), etag });
        return { modified: true, etag };
      },
    };

    // Instance 1: login and push transaction
    const store1 = new NetlifyBlobsApiStore({ blobs: mockBlobs });
    const app1 = createApp({ store: store1, config });

    const health1 = await (await app1.request('/api/v1/health')).json();
    expect(health1.storage).toBe('netlify-blobs');

    const login1 = await (
      await app1.request('/api/v1/auth/dev-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'rochman.ryeka@gmail.com', name: 'Rochman', deviceId: 'phone-1' }),
      })
    ).json();

    const txId = crypto.randomUUID();
    const now = '2026-12-13T11:00:00.000Z';
    const pushRes = await app1.request('/api/v1/sync/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login1.accessToken}`,
      },
      body: JSON.stringify({
        deviceId: 'phone-1',
        operations: [
          {
            operationId: crypto.randomUUID(),
            entityType: 'transactions',
            entityId: txId,
            action: 'upsert',
            clientTimestamp: now,
            payload: {
              id: txId,
              type: 'expense',
              amount: 15000,
              walletId: 'wallet-cash-default',
              toWalletId: null,
              adminFee: 0,
              categoryId: 'cat-exp-food',
              note: 'Kopi susu',
              occurredAt: now,
              source: 'voice',
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
            },
          },
        ],
      }),
    });
    expect(pushRes.status).toBe(200);

    // Instance 2 (simulated serverless cold start with brand-new NetlifyBlobsApiStore)
    const store2 = new NetlifyBlobsApiStore({ blobs: mockBlobs });
    const app2 = createApp({ store: store2, config });

    // Re-login after cold start must produce the EXACT same deterministic userId and pull the persisted transaction
    const login2 = await (
      await app2.request('/api/v1/auth/dev-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'rochman.ryeka@gmail.com', name: 'Rochman', deviceId: 'phone-2' }),
      })
    ).json();

    expect(login2.user.id).toBe(login1.user.id);

    const pullRes = await app2.request('/api/v1/sync/pull?cursor=0', {
      headers: { Authorization: `Bearer ${login2.accessToken}` },
    });
    expect(pullRes.status).toBe(200);
    const pullJson = await pullRes.json();
    expect(pullJson.changes.transactions).toHaveLength(1);
    expect(pullJson.changes.transactions[0].id).toBe(txId);
    expect(pullJson.changes.transactions[0].amount).toBe(15000);
  });

  it('dynamically resolves custom wallet like "Bank Jago" for Gemini voice income even if walletName is omitted', async () => {
    const store = new MemoryApiStore();
    const mockedApp = createApp({
      store,
      config,
      geminiRunner: async () =>
        JSON.stringify({
          transcript: 'pemasukan bank jago 1jt',
          items: [
            {
              type: 'income',
              amount: 1000000,
              dateOffsetDays: 0,
              note: 'Pemasukan Bank Jago',
              confidence: 0.95,
              // Intentionally omit walletName to verify dynamic transcript/note fallback
            },
          ],
        }),
    });

    const aiRes = await mockedApp.request('/api/v1/ai/parse-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'pemasukan bank jago 1jt',
        referenceIso: '2026-12-13T13:00:00+07:00',
        wallets: [
          { id: 'wallet-cash-default', name: 'Dompet Tunai', type: 'cash' },
          { id: 'wallet-bank-jago', name: 'Bank Jago', type: 'bank' },
        ],
        categories: [{ id: 'cat-inc-other', name: 'Pemasukan Lain', type: 'income' }],
      }),
    });
    expect(aiRes.status).toBe(200);
    const aiJson = await aiRes.json();
    expect(aiJson.engine).toBe('gemini');
    expect(aiJson.items).toHaveLength(1);
    expect(aiJson.items[0].type).toBe('income');
    expect(aiJson.items[0].amount).toBe(1000000);
    expect(aiJson.items[0].walletId).toBe('wallet-bank-jago');
  });

  it('parses a receipt image via /api/v1/ai/parse-receipt using Gemini multimodal input', async () => {
    const store = new MemoryApiStore();
    let capturedImageMime: string | undefined;
    let capturedImageData: string | undefined;

    const mockedApp = createApp({
      store,
      config,
      geminiRunner: async ({ image }) => {
        capturedImageMime = image?.mimeType;
        capturedImageData = image?.data;
        return JSON.stringify({
          transcript: 'Indomaret · Kopi, Roti, Air Mineral · Total Rp 42.500 (QRIS Bank Jago)',
          items: [
            {
              type: 'expense',
              amount: 42500,
              dateOffsetDays: 0,
              explicitDate: '2026-12-14',
              categoryName: 'Makan & Minum',
              walletName: 'Bank Jago',
              note: 'Indomaret — Kopi, Roti, Air Mineral',
              confidence: 0.94,
            },
          ],
        });
      },
    });

    const sampleBase64 = Buffer.from('fake-jpeg-receipt-bytes-for-unit-test').toString('base64');
    const res = await mockedApp.request('/api/v1/ai/parse-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: sampleBase64,
        mimeType: 'image/jpeg',
        hintText: 'bayar pakai Bank Jago',
        referenceIso: '2026-12-15T14:00:00+07:00',
        wallets: [
          { id: 'wallet-cash-default', name: 'Dompet Tunai', type: 'cash' },
          { id: 'wallet-bank-jago', name: 'Bank Jago', type: 'bank' },
        ],
        categories: [{ id: 'cat-exp-food', name: 'Makan & Minum', type: 'expense' }],
      }),
    });

    expect(res.status).toBe(200);
    expect(capturedImageMime).toBe('image/jpeg');
    expect(capturedImageData).toBe(sampleBase64);

    const json = await res.json();
    expect(json.engine).toBe('gemini');
    expect(json.items).toHaveLength(1);
    expect(json.items[0].amount).toBe(42500);
    expect(json.items[0].walletId).toBe('wallet-bank-jago');
    expect(json.items[0].categoryId).toBe('cat-exp-food');
    expect(json.items[0].dateLabel).toBe('2026-12-14');
    expect(json.items[0].note).toContain('Indomaret');
  });

  it('returns graceful warning on /api/v1/ai/parse-receipt when GEMINI_API_KEY is missing', async () => {
    const store = new MemoryApiStore();
    const unconfiguredApp = createApp({
      store,
      config: { ...config, geminiApiKey: '' },
    });

    const sampleBase64 = Buffer.from('fake-jpeg-receipt-bytes-for-unit-test').toString('base64');
    const res = await unconfiguredApp.request('/api/v1/ai/parse-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: sampleBase64,
        mimeType: 'image/jpeg',
        referenceIso: '2026-12-15T14:00:00+07:00',
      }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.items).toHaveLength(0);
    expect(json.warning).toMatch(/GEMINI_API_KEY/);
  });

  it('rejects missing or default JWT_SECRET in production runtime', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'veridger-dev-jwt-secret-please-override-in-production-32chars',
      }),
    ).toThrow(/JWT_SECRET/);
  });
});
