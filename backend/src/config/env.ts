import dotenv from 'dotenv';

dotenv.config();

const parseOrigins = (raw?: string): string[] => {
  if (!raw) return ['http://localhost:3000', 'http://localhost:5173'];
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
};

const requireSecret = (name: string, minLength = 32): string => {
  const value = process.env[name];
  if (!value || value.trim().length < minLength) {
    throw new Error(
      `Missing or weak environment variable "${name}". Must be set and at least ${minLength} characters long.`
    );
  }
  return value.trim();
};

export const getEnvConfig = () => {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';

  return {
    nodeEnv,
    isProd,
    port: Number(process.env.PORT || 5000),
    databaseUrl: process.env.DATABASE_URL || '',
    jwtAccessSecret: requireSecret('JWT_ACCESS_SECRET', 32),
    jwtRefreshSecret: requireSecret('JWT_REFRESH_SECRET', 32),
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtRefreshExpiresInDays: Math.max(1, Number(process.env.JWT_REFRESH_EXPIRES_IN_DAYS || 7)),
    encryptionKey: process.env.ENCRYPTION_KEY || '',
    allowedOrigins: parseOrigins(process.env.ALLOWED_ORIGINS),
    cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : isProd,
    bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 12),
    maxFailedLogins: Number(process.env.MAX_FAILED_LOGINS || 5),
    lockoutMinutes: Number(process.env.LOCKOUT_MINUTES || 15)
  };
};

// Lazily validated singleton so test suites can set process.env before importing
let cachedConfig: ReturnType<typeof getEnvConfig> | null = null;

export const env = () => {
  if (!cachedConfig) {
    cachedConfig = getEnvConfig();
  }
  return cachedConfig;
};

export const resetEnvCache = () => {
  cachedConfig = null;
};
