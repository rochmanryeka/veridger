import type {
  AuthSessionResponse,
  ReceiptParseRequest,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  VoiceParseRequest,
  VoiceParseResponse,
} from '@veridger/shared';
import { getApiBaseUrl, getOrCreateDeviceId } from '../platform/runtime';
import { loadStoredSession, saveStoredSession, type StoredAuthSession } from '../platform/authBridge';

export class ApiHttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface SyncTransport {
  push(body: SyncPushRequest): Promise<SyncPushResponse>;
  pull(cursor: number, limit?: number): Promise<SyncPullResponse>;
  isAuthenticated(): boolean;
}

export type ServerStorageKind = 'postgres' | 'netlify-blobs' | 'memory' | 'unknown';

export interface ServerCapabilities {
  reachable: boolean;
  storage: ServerStorageKind;
  googleOAuthConfigured: boolean;
  googleClientId: string | null;
  devAuthEnabled: boolean;
  restrictedAccess: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
}

export async function fetchServerCapabilities(): Promise<ServerCapabilities> {
  const baseUrl = getApiBaseUrl();
  try {
    const [healthRes, authRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/health`),
      fetch(`${baseUrl}/api/v1/auth/config`),
    ]);
    if (!healthRes.ok || !authRes.ok) {
      throw new Error('Server health check failed');
    }
    const health = (await healthRes.json()) as {
      storage?: ServerStorageKind;
      ai?: { geminiConfigured?: boolean; model?: string };
    };
    const auth = (await authRes.json()) as {
      googleOAuthConfigured?: boolean;
      googleClientId?: string | null;
      devAuthEnabled?: boolean;
      restrictedAccess?: boolean;
    };
    return {
      reachable: true,
      storage: health.storage ?? 'unknown',
      googleOAuthConfigured: Boolean(auth.googleOAuthConfigured),
      googleClientId: auth.googleClientId ?? null,
      devAuthEnabled: Boolean(auth.devAuthEnabled),
      restrictedAccess: Boolean(auth.restrictedAccess),
      geminiConfigured: Boolean(health.ai?.geminiConfigured),
      geminiModel: health.ai?.model ?? 'gemini-3.5-flash-lite',
    };
  } catch {
    return {
      reachable: false,
      storage: 'unknown',
      googleOAuthConfigured: false,
      googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || null,
      devAuthEnabled: import.meta.env.VITE_ENABLE_DEV_AUTH === 'true',
      restrictedAccess: false,
      geminiConfigured: false,
      geminiModel: 'veridger-local-id-v1',
    };
  }
}

export async function revokeServerRefreshToken(refreshToken: string): Promise<void> {
  try {
    await fetch(`${getApiBaseUrl()}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    // Best-effort revocation when offline
  }
}

async function refreshAccessToken(session: StoredAuthSession): Promise<StoredAuthSession> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      refreshToken: session.refreshToken,
      deviceId: getOrCreateDeviceId(),
    }),
  });
  if (!res.ok) {
    saveStoredSession(null);
    throw new ApiHttpError(401, 'Sesi login kedaluwarsa. Silakan masuk ulang.');
  }
  const refreshed = (await res.json()) as AuthSessionResponse;
  saveStoredSession(refreshed);
  return { ...refreshed, obtainedAt: Date.now() };
}

async function authenticatedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  let session = loadStoredSession();
  if (!session) {
    throw new ApiHttpError(401, 'Belum login ke akun cloud.');
  }

  const doRequest = (accessToken: string) =>
    fetch(`${getApiBaseUrl()}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
        Authorization: `Bearer ${accessToken}`,
      },
    });

  let res = await doRequest(session.accessToken);
  if (res.status === 401) {
    session = await refreshAccessToken(session);
    res = await doRequest(session.accessToken);
  }
  return res;
}

export function createHttpSyncTransport(): SyncTransport {
  return {
    isAuthenticated() {
      return loadStoredSession() !== null;
    },
    async push(body: SyncPushRequest): Promise<SyncPushResponse> {
      const res = await authenticatedFetch('/api/v1/sync/push', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new ApiHttpError(res.status, err.error || `Gagal mengirim antrean (HTTP ${res.status})`);
      }
      return (await res.json()) as SyncPushResponse;
    },
    async pull(cursor: number, limit = 200): Promise<SyncPullResponse> {
      const res = await authenticatedFetch(`/api/v1/sync/pull?cursor=${cursor}&limit=${limit}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new ApiHttpError(res.status, err.error || `Gagal mengambil pembaruan (HTTP ${res.status})`);
      }
      return (await res.json()) as SyncPullResponse;
    },
  };
}

export async function requestServerVoiceParse(req: VoiceParseRequest): Promise<VoiceParseResponse> {
  const session = loadStoredSession();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }
  const res = await fetch(`${getApiBaseUrl()}/api/v1/ai/parse-voice`, {
    method: 'POST',
    headers,
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new ApiHttpError(res.status, err.error || 'Gagal memproses suara di server AI.');
  }
  return (await res.json()) as VoiceParseResponse;
}

export async function requestServerReceiptParse(req: ReceiptParseRequest): Promise<VoiceParseResponse> {
  const session = loadStoredSession();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }
  const res = await fetch(`${getApiBaseUrl()}/api/v1/ai/parse-receipt`, {
    method: 'POST',
    headers,
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new ApiHttpError(res.status, err.error || 'Gagal memindai foto struk di server AI.');
  }
  return (await res.json()) as VoiceParseResponse;
}
