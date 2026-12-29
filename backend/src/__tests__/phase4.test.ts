process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_key_that_is_over_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_that_is_over_32_characters_long';
process.env.ALLOWED_ORIGINS = 'http://localhost:3000';

import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app';
import prisma from '../utils/prisma';
import { executeWithResilience } from '../gateway/resilientClient';

const signToken = (user_id: string, role = 'CITIZEN') =>
  jwt.sign(
    { user_id, email: `${user_id}@example.com`, role, token_type: 'access' },
    process.env.JWT_ACCESS_SECRET!
  );

const mockActiveUser = (user_id: string, role = 'CITIZEN') =>
  jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
    user_id,
    email: `${user_id}@example.com`,
    role,
    is_active: true,
    is_suspended: false,
    deleted_at: null
  } as any);

describe('Phase 4: Gateway Resilience, Notifications, Dashboard & Admin APIs', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Resilient API Gateway Client', () => {
    it('retries transient failures and succeeds', async () => {
      let calls = 0;
      const result = await executeWithResilience({
        traceId: 'tr-retry',
        environment: 'MOCK',
        retryCount: 2,
        backoffMs: 10,
        operation: async () => {
          calls += 1;
          if (calls < 2) throw new Error('Transient network error');
          return { ok: true };
        }
      });

      expect(result.success).toBe(true);
      expect(result.attempts).toBe(2);
      expect(result.data).toEqual({ ok: true });
    });

    it('does not retry non-retryable 400 client errors', async () => {
      let calls = 0;
      const result = await executeWithResilience({
        traceId: 'tr-no-retry',
        environment: 'SANDBOX',
        retryCount: 3,
        backoffMs: 10,
        operation: async () => {
          calls += 1;
          const err: any = new Error('Bad request');
          err.status = 400;
          throw err;
        }
      });

      expect(result.success).toBe(false);
      expect(calls).toBe(1);
    });

    it('enforces connector timeout', async () => {
      const result = await executeWithResilience({
        traceId: 'tr-timeout',
        environment: 'MOCK',
        timeoutMs: 30,
        retryCount: 0,
        operation: async () =>
          new Promise((resolve) => setTimeout(() => resolve('late'), 200))
      });

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('GATEWAY_TIMEOUT');
    });
  });

  describe('Citizen Dashboard & Notifications', () => {
    it('requires authentication for dashboard summary', async () => {
      const res = await request(app).get('/api/v1/dashboard/summary');
      expect(res.status).toBe(401);
    });

    it('blocks User A from marking User B notification as read', async () => {
      mockActiveUser('user-a');
      jest.spyOn(prisma.notification, 'findFirst').mockResolvedValue(null);

      const res = await request(app)
        .patch('/api/v1/notifications/notif-b/read')
        .set('Authorization', `Bearer ${signToken('user-a')}`);

      expect(res.status).toBe(404);
    });
  });

  describe('Admin APIs & CSV Injection Prevention', () => {
    it('blocks CITIZEN from admin overview and report export', async () => {
      mockActiveUser('user-a', 'CITIZEN');
      const r1 = await request(app)
        .get('/api/v1/admin/overview')
        .set('Authorization', `Bearer ${signToken('user-a', 'CITIZEN')}`);
      expect(r1.status).toBe(403);

      mockActiveUser('user-a', 'CITIZEN');
      const r2 = await request(app)
        .get('/api/v1/admin/reports/export?type=applications&format=csv')
        .set('Authorization', `Bearer ${signToken('user-a', 'CITIZEN')}`);
      expect(r2.status).toBe(403);
    });

    it('neutralizes CSV formula injection in exported reports', async () => {
      mockActiveUser('admin-1', 'ADMIN');
      jest.spyOn(prisma.serviceApplication, 'findMany').mockResolvedValue([
        {
          external_ref: '=CMD|calc',
          canonical_status: 'SUBMITTED',
          created_at: new Date('2026-01-01T00:00:00Z'),
          service: { code: 'SVC-1', name: '+Formula Name' }
        }
      ] as any);

      const res = await request(app)
        .get('/api/v1/admin/reports/export?type=applications&format=csv')
        .set('Authorization', `Bearer ${signToken('admin-1', 'ADMIN')}`);

      expect(res.status).toBe(200);
      expect(res.text).toContain("'=CMD|calc");
      expect(res.text).toContain("'+Formula Name");
    });
  });
});
