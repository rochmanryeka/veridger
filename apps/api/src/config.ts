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
  enableDevAuth: boolean;
  geminiApiKey: string;
  geminiModel: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const isProdRuntime =
    env.NODE_ENV === 'production' ||
    env.CONTEXT === 'production' ||
    Boolean(env.AWS_LAMBDA_FUNCTION_NAME);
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
  return {
    port: Number.parseInt(env.PORT ?? '8787', 10),
    nodeEnv,
    databaseUrl: env.DATABASE_URL ?? '',
    jwtSecret: env.JWT_SECRET ?? 'veridger-dev-jwt-secret-please-override-in-production-32chars',
    corsOrigins: corsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    googleClientId: env.GOOGLE_CLIENT_ID ?? '',
    googleClientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
    googleRedirectUri: env.GOOGLE_REDIRECT_URI ?? defaultRedirect,
    enableDevAuth: isProdRuntime ? env.ENABLE_DEV_AUTH === 'true' : (env.ENABLE_DEV_AUTH ?? 'true') === 'true',
    geminiApiKey: env.GEMINI_API_KEY ?? '',
    geminiModel: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  };
}
