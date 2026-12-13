import type { AuthSessionResponse } from '@veridger/shared';
import { getApiBaseUrl, getOrCreateDeviceId, isTauriRuntime } from './runtime';

const SESSION_STORAGE_KEY = 'veridger_auth_session_v1';
const PKCE_VERIFIER_KEY = 'veridger_oauth_pkce_verifier';
const PKCE_STATE_KEY = 'veridger_oauth_pkce_state';

export interface StoredAuthSession extends AuthSessionResponse {
  obtainedAt: number;
}

export function loadStoredSession(): StoredAuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAuthSession;
    if (!parsed?.accessToken || !parsed?.refreshToken || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: AuthSessionResponse | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    const payload: StoredAuthSession = { ...session, obtainedAt: Date.now() };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function base64UrlEncode(buffer: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < buffer.length; i++) {
    binary += String.fromCharCode(buffer[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function generatePkcePair(): Promise<{ verifier: string; challenge: string; state: string }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = base64UrlEncode(randomBytes);

  const stateBytes = new Uint8Array(16);
  crypto.getRandomValues(stateBytes);
  const state = base64UrlEncode(stateBytes);

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(new Uint8Array(digest));
  return { verifier, challenge, state };
}

export function getOAuthRedirectUri(): string {
  if (isTauriRuntime()) {
    return 'veridger://auth/callback';
  }
  return `${window.location.origin}/auth/callback`;
}

/**
 * Initiates Google OAuth 2.0 Authorization Code + PKCE flow.
 * Compatible with Web PWA redirects and ready for Tauri 2.0 deep-links.
 */
export async function startGooglePkceLogin(googleClientId: string): Promise<void> {
  const { verifier, challenge, state } = await generatePkcePair();
  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  sessionStorage.setItem(PKCE_STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: googleClientId,
    redirect_uri: getOAuthRedirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    access_type: 'offline',
    prompt: 'select_account',
  });

  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}

export async function completeGoogleCallbackIfPresent(): Promise<AuthSessionResponse | null> {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return null;

  const expectedState = sessionStorage.getItem(PKCE_STATE_KEY);
  const codeVerifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);

  // Clean callback URL immediately
  window.history.replaceState({}, document.title, '/');

  sessionStorage.removeItem(PKCE_STATE_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);

  if (!expectedState || !codeVerifier || expectedState !== state) {
    throw new Error('Verifikasi state OAuth Google gagal. Silakan coba masuk lagi.');
  }

  const res = await fetch(`${getApiBaseUrl()}/api/v1/auth/google/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      codeVerifier,
      redirectUri: getOAuthRedirectUri(),
      deviceId: getOrCreateDeviceId(),
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Gagal login dengan Google.' }));
    throw new Error(err.error || 'Gagal login dengan Google.');
  }

  const session = (await res.json()) as AuthSessionResponse;
  saveStoredSession(session);
  return session;
}

export async function loginWithDevBridge(email: string, name: string): Promise<AuthSessionResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/auth/dev-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      name,
      deviceId: getOrCreateDeviceId(),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Server backend tidak dapat dihubungi.' }));
    throw new Error(err.error || 'Gagal masuk mode sinkronisasi dev.');
  }
  const session = (await res.json()) as AuthSessionResponse;
  saveStoredSession(session);
  return session;
}
