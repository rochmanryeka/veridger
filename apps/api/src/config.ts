import 'dotenv/config';

export interface ApiConfig {
  port: number;
  nodeEnv: string;
  databaseUrl: string;
  jwtSecret: string;
  corsOrigins: string[];
  googleClientId: string;
  googleClientSecret: string;
  googleRedirectUri: string;
  allowedEmails: string[];
  requireAuthForAi: boolean;
  enableDevAuth: boolean;
  geminiApiKey: string;
  geminiModel: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const isProdRuntime =
    env.NODE_ENV === 'production' ||
    env.CONTEXT === 'production' ||
    env.NETLIFY === 'true' ||
    Boolean(env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(env.URL?.startsWith('https://'));
  const nodeEnv = env.NODE_ENV ?? (isProdRuntime ? 'production' : 'development');
  const defaultOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'https://veridger.ryeka.my.id',
    env.URL,
    env.DEPLOY_PRIME_URL,
  ].filter(Boolean);
  const corsRaw = env.CORS_ORIGIN ?? defaultOrigins.join(',');
  const defaultRedirect = env.URL ? `${env.URL.replace(/\/+$/, '')}/auth/callback` : 'http://localhost:5173/auth/callback';
  const allowedEmails = (env.ALLOWED_EMAILS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const DEV_JWT_FALLBACK = 'veridger-dev-jwt-secret-please-override-in-production-32chars';
  const jwtSecret = env.JWT_SECRET?.trim() || (isProdRuntime ? '' : DEV_JWT_FALLBACK);
  if (isProdRuntime && (jwtSecret.length < 32 || jwtSecret === DEV_JWT_FALLBACK)) {
    throw new Error(
      'JWT_SECRET must be configured with a strong random secret (at least 32 characters) in production.',
    );
  }
  return {
    port: Number.parseInt(env.PORT ?? '8787', 10),
    nodeEnv,
    databaseUrl: env.DATABASE_URL || env.NETLIFY_DB_URL || '',
    jwtSecret,
    corsOrigins: corsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    googleClientId: env.GOOGLE_CLIENT_ID ?? '',
    googleClientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
    googleRedirectUri: env.GOOGLE_REDIRECT_URI ?? defaultRedirect,
    allowedEmails,
    requireAuthForAi: isProdRuntime
      ? (env.REQUIRE_AUTH_FOR_AI ?? 'true') === 'true'
      : env.REQUIRE_AUTH_FOR_AI === 'true',
    enableDevAuth: isProdRuntime ? env.ENABLE_DEV_AUTH === 'true' : (env.ENABLE_DEV_AUTH ?? 'true') === 'true',
    geminiApiKey: env.GEMINI_API_KEY ?? '',
    geminiModel: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  };
}
