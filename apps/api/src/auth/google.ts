import { OAuth2Client } from 'google-auth-library';
import type { ApiConfig } from '../config.js';

export interface VerifiedGoogleIdentity {
  googleSub: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export async function verifyGoogleIdToken(
  idToken: string,
  config: ApiConfig,
): Promise<VerifiedGoogleIdentity> {
  if (!config.googleClientId) {
    throw new Error('GOOGLE_CLIENT_ID belum dikonfigurasi di server.');
  }

  const client = new OAuth2Client(config.googleClientId);
  const ticket = await client.verifyIdToken({
    idToken,
    audience: config.googleClientId,
  });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new Error('Token Google tidak valid atau email belum terverifikasi.');
  }

  return {
    googleSub: payload.sub,
    email: payload.email,
    name: payload.name ?? payload.email.split('@')[0],
    avatarUrl: payload.picture ?? null,
  };
}

export async function exchangeGooglePkceCode(
  input: { code: string; codeVerifier: string; redirectUri: string },
  config: ApiConfig,
): Promise<VerifiedGoogleIdentity> {
  if (!config.googleClientId || !config.googleClientSecret) {
    throw new Error('GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum dikonfigurasi di server.');
  }

  const body = new URLSearchParams({
    client_id: config.googleClientId,
    client_secret: config.googleClientSecret,
    code: input.code,
    code_verifier: input.codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: input.redirectUri || config.googleRedirectUri,
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Gagal menukar kode OAuth Google: ${errText}`);
  }

  const tokenJson = (await tokenRes.json()) as { id_token?: string };
  if (!tokenJson.id_token) {
    throw new Error('Google tidak mengembalikan id_token.');
  }

  return verifyGoogleIdToken(tokenJson.id_token, config);
}
