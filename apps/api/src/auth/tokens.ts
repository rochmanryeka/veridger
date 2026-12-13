import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { UserProfile } from '@veridger/shared';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 30;

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(40).toString('base64url');
}

export async function signAccessToken(user: UserProfile, jwtSecret: string): Promise<string> {
  const key = new TextEncoder().encode(jwtSecret);
  return new SignJWT({
    sub: user.id,
    email: user.email,
    name: user.name,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setIssuer('veridger-api')
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(key);
}

export async function verifyAccessToken(
  token: string,
  jwtSecret: string,
): Promise<{ userId: string; email: string; name: string }> {
  const key = new TextEncoder().encode(jwtSecret);
  const { payload } = await jwtVerify(token, key, { issuer: 'veridger-api' });
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Token tidak memiliki subjek');
  }
  return {
    userId: payload.sub,
    email: String(payload.email ?? ''),
    name: String(payload.name ?? ''),
  };
}
