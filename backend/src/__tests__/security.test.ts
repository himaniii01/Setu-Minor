process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_key_that_is_over_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_that_is_over_32_characters_long';
process.env.ENCRYPTION_KEY = 'test_encryption_key_that_is_over_32_characters_long';
process.env.ALLOWED_ORIGINS = 'http://localhost:3000';

import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app';
import prisma from '../utils/prisma';
import { getEnvConfig } from '../config/env';
import {
  encryptSensitive,
  decryptSensitive,
  hashToken,
  safeEqual,
  maskEmail,
  maskMobile,
  generateOtpCode
} from '../utils/crypto';
import { logAuditEvent } from '../middlewares/auditMiddleware';

describe('Phase 1 Security, Config & Multi-User Isolation', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Environment & Crypto Utilities', () => {
    it('fails fast when JWT_ACCESS_SECRET is missing or too short', () => {
      const original = process.env.JWT_ACCESS_SECRET;
      process.env.JWT_ACCESS_SECRET = 'short';
      expect(() => getEnvConfig()).toThrow(/JWT_ACCESS_SECRET/);
      process.env.JWT_ACCESS_SECRET = original;
    });

    it('hashes tokens deterministically and compares in constant time', () => {
      const h1 = hashToken('abc');
      const h2 = hashToken('abc');
      const h3 = hashToken('def');
      expect(h1).toBe(h2);
      expect(safeEqual(h1, h2)).toBe(true);
      expect(safeEqual(h1, h3)).toBe(false);
    });

    it('encrypts and decrypts sensitive values with AES-256-GCM', () => {
      const secret = 'digilocker-oauth-token-sample-12345';
      const encrypted = encryptSensitive(secret);
      expect(encrypted).not.toContain(secret);
      expect(decryptSensitive(encrypted)).toBe(secret);
    });

    it('masks email and mobile numbers properly', () => {
      expect(maskEmail('citizen@example.com')).toBe('ci***@example.com');
      expect(maskMobile('9876543210')).toBe('******3210');
      expect(generateOtpCode(6)).toMatch(/^\d{6}$/);
    });
  });

  describe('Audit Log Redaction', () => {
    it('redacts sensitive fields recursively before persisting', async () => {
      const createSpy = jest.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as any);
      await logAuditEvent('user:1', 'TEST_ACTION', 'res:1', 'tr-1', {
        password: 'SecretPassword123!',
        nested: {
          otp: '123456',
          aadhaar_number: '123456789012',
          safe_field: 'ok'
        }
      });

      expect(createSpy).toHaveBeenCalledTimes(1);
      const savedMeta = JSON.parse((createSpy.mock.calls[0][0] as any).data.redacted_metadata);
      expect(savedMeta.password).toBe('[REDACTED]');
      expect(savedMeta.nested.otp).toBe('[REDACTED]');
      expect(savedMeta.nested.aadhaar_number).toBe('[REDACTED]');
      expect(savedMeta.nested.safe_field).toBe('ok');
    });
  });

  describe('Auth Validation & RBAC', () => {
    it('rejects registration with weak password', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: 'new@example.com',
        mobile_number: '9876543210',
        password: 'weak',
        full_name: 'Test User'
      });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects unauthenticated requests to private routes', async () => {
      const res = await request(app).get('/api/v1/applications');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects access token with wrong token_type', async () => {
      const wrongToken = jwt.sign(
        { user_id: 'u1', email: 'a@b.com', role: 'CITIZEN', token_type: 'refresh' },
        process.env.JWT_ACCESS_SECRET!
      );
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${wrongToken}`);
      expect(res.status).toBe(401);
    });

    it('blocks CITIZEN from accessing ADMIN routes', async () => {
      jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        user_id: 'cit-1',
        email: 'cit1@example.com',
        role: 'CITIZEN',
        is_active: true,
        is_suspended: false,
        deleted_at: null
      } as any);

      const token = jwt.sign(
        { user_id: 'cit-1', email: 'cit1@example.com', role: 'CITIZEN', token_type: 'access' },
        process.env.JWT_ACCESS_SECRET!
      );

      const res = await request(app)
        .get('/api/v1/admin/audit-logs')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('denies login without fallback demo user matching', async () => {
      jest.spyOn(prisma.user, 'findFirst').mockResolvedValue(null);
      jest.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as any);

      const res = await request(app).post('/api/v1/auth/login').send({
        identifier: 'admin',
        password: 'Password123!'
      });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('Multi-User Data Isolation (IDOR Protection)', () => {
    it('prevents User A from reading User B application by ID', async () => {
      jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        user_id: 'user-a',
        email: 'a@example.com',
        role: 'CITIZEN',
        is_active: true,
        is_suspended: false,
        deleted_at: null
      } as any);

      jest.spyOn(prisma.serviceApplication, 'findUnique').mockResolvedValue({
        application_id: 'app-b-1',
        user_id: 'user-b',
        external_ref: 'SETU-TEST-001',
        canonical_status: 'SUBMITTED',
        form_data: JSON.stringify({ secret: 'user-b-private-data' })
      } as any);

      const tokenA = jwt.sign(
        { user_id: 'user-a', email: 'a@example.com', role: 'CITIZEN', token_type: 'access' },
        process.env.JWT_ACCESS_SECRET!
      );

      const res = await request(app)
        .get('/api/v1/applications/app-b-1')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('prevents User A from refreshing status on User B application', async () => {
      jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        user_id: 'user-a',
        email: 'a@example.com',
        role: 'CITIZEN',
        is_active: true,
        is_suspended: false,
        deleted_at: null
      } as any);

      jest.spyOn(prisma.serviceApplication, 'findUnique').mockResolvedValue({
        application_id: 'app-b-1',
        user_id: 'user-b',
        canonical_status: 'SUBMITTED',
        service: { provider: 'Mock' }
      } as any);

      const tokenA = jwt.sign(
        { user_id: 'user-a', email: 'a@example.com', role: 'CITIZEN', token_type: 'access' },
        process.env.JWT_ACCESS_SECRET!
      );

      const res = await request(app)
        .post('/api/v1/applications/app-b-1/refresh-status')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('redacts form_data on unauthenticated trackByReference calls', async () => {
      jest.spyOn(prisma.serviceApplication, 'findFirst').mockResolvedValue({
        application_id: 'app-1',
        user_id: 'user-b',
        external_ref: 'SETU-REF-001',
        canonical_status: 'UNDER_REVIEW',
        form_data: JSON.stringify({ income: 120000, full_name: 'Private Name' }),
        service: { code: 'INC-CERT-01', name: 'Income Certificate' },
        statuses: []
      } as any);

      const res = await request(app).get('/api/v1/applications/track/SETU-REF-001');
      expect(res.status).toBe(200);
      expect(res.body.application.external_ref).toBe('SETU-REF-001');
      expect(res.body.application.canonical_status).toBe('UNDER_REVIEW');
      expect(res.body.application.form_data).toBeUndefined();
      expect(res.body.application.user_id).toBeUndefined();
    });
  });

  describe('CORS Policy', () => {
    it('blocks unapproved cross-origin requests', async () => {
      const res = await request(app)
        .get('/health')
        .set('Origin', 'https://evil.example.com');
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('CORS_ORIGIN_DENIED');
    });
  });
});
