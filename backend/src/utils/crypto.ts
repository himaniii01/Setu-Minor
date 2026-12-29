import crypto from 'crypto';
import { env } from '../config/env';

/**
 * Generates a cryptographically secure random opaque token.
 */
export const generateOpaqueToken = (bytes = 48): string => {
  return crypto.randomBytes(bytes).toString('hex');
};

/**
 * Generates a numeric OTP (default 6 digits) using crypto.randomInt.
 */
export const generateOtpCode = (digits = 6): string => {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits);
  return crypto.randomInt(min, max).toString();
};

/**
 * Deterministic SHA-256 hash for storing refresh/reset/verification tokens safely.
 */
export const hashToken = (token: string): string => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

/**
 * Timing-safe string equality check.
 */
export const safeEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Derives a 32-byte encryption key from ENCRYPTION_KEY env var.
 */
const getAesKey = (): Buffer => {
  const raw = env().encryptionKey;
  if (!raw || raw.length < 32) {
    throw new Error('ENCRYPTION_KEY environment variable must be set (at least 32 chars) for field encryption.');
  }
  return crypto.createHash('sha256').update(raw).digest();
};

/**
 * Encrypts sensitive strings (e.g. DigiLocker tokens) using AES-256-GCM.
 */
export const encryptSensitive = (plaintext: string): string => {
  const key = getAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
};

/**
 * Decrypts AES-256-GCM encrypted strings produced by encryptSensitive.
 */
export const decryptSensitive = (payload: string): string => {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted payload format');
  }
  const [ivHex, authTagHex, dataHex] = parts;
  const key = getAesKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
};

/**
 * Masks email/mobile for safe logging & UI display.
 */
export const maskEmail = (email: string): string => {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
};

export const maskMobile = (mobile: string): string => {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `${'*'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
};
