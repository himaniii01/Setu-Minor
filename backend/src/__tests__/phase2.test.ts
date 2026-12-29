process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_key_that_is_over_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_that_is_over_32_characters_long';
process.env.ALLOWED_ORIGINS = 'http://localhost:3000';

import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app';
import prisma from '../utils/prisma';
import {
  evaluateEligibilityCriteria,
  PRELIMINARY_DISCLAIMER
} from '../services/eligibilityEvaluator';

const signToken = (user_id: string, role = 'CITIZEN') =>
  jwt.sign(
    { user_id, email: `${user_id}@example.com`, role, token_type: 'access' },
    process.env.JWT_ACCESS_SECRET!
  );

describe('Phase 2: Services, DB-Driven Eligibility & Application Lifecycle', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Eligibility Rule Evaluator', () => {
    it('evaluates matching multi-factor criteria with preliminary disclaimer', () => {
      const result = evaluateEligibilityCriteria(
        {
          min_age: 18,
          max_income: 250000,
          allowed_categories: ['SC', 'ST', 'BC'],
          allowed_states: ['Delhi NCR'],
          min_attendance: 75
        },
        {
          age: 21,
          annual_income: 180000,
          category: 'BC',
          state: 'Delhi NCR',
          college_attendance: 85
        }
      );

      expect(result.isEligible).toBe(true);
      expect(result.missingFields).toEqual([]);
      expect(result.matchedCriteria.length).toBeGreaterThanOrEqual(4);
      expect(result.disclaimer).toBe(PRELIMINARY_DISCLAIMER);
    });

    it('reports missing information warnings when required criteria fields are omitted', () => {
      const result = evaluateEligibilityCriteria(
        { max_income: 200000, allowed_employment_statuses: ['Student'] },
        {}
      );

      expect(result.isEligible).toBe(false);
      expect(result.missingFields).toEqual(expect.arrayContaining(['annual_income', 'employment_status']));
      expect(result.disclaimer).toBe(PRELIMINARY_DISCLAIMER);
    });

    it('fails criteria clearly when income exceeds limit or taxpayer ineligible', () => {
      const result = evaluateEligibilityCriteria(
        { max_income: 250000, disallowed_taxpayer: true },
        { annual_income: 400000, is_taxpayer: 'Yes' }
      );

      expect(result.isEligible).toBe(false);
      expect(result.reasons.length).toBe(2);
    });
  });

  describe('Eligibility API', () => {
    it('reads active DB rule and records history for authenticated user', async () => {
      jest.spyOn(prisma.eligibilityRule, 'findFirst').mockResolvedValue({
        rule_id: 'rule-1',
        scheme_code: 'SCH-POST-01',
        scheme_title: 'Post-Matric Tuition Fee Waiver',
        benefit: '100% Fee Waiver',
        version: 2,
        is_active: true,
        criteria: { max_income: 250000, min_attendance: 75 },
        effective_from: new Date('2025-01-01')
      } as any);
      const historySpy = jest.spyOn(prisma.eligibilityCheckHistory, 'create').mockResolvedValue({} as any);

      const res = await request(app)
        .post('/api/v1/eligibility/check')
        .set('Authorization', `Bearer ${signToken('cit-1')}`)
        .send({
          scheme_code: 'SCH-POST-01',
          fields: { annual_income: 150000, college_attendance: 88 }
        });

      expect(res.status).toBe(200);
      expect(res.body.isEligible).toBe(true);
      expect(res.body.ruleVersion).toBe(2);
      expect(res.body.disclaimer).toBe(PRELIMINARY_DISCLAIMER);
      expect(historySpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Service Bookmarks', () => {
    it('requires authentication to bookmark a service', async () => {
      const res = await request(app).post('/api/v1/services/svc-1/bookmark');
      expect(res.status).toBe(401);
    });
  });

  describe('Application Lifecycle & Review Security', () => {
    const mockActiveUser = (user_id: string, role = 'CITIZEN') =>
      jest.spyOn(prisma.user, 'findUnique').mockResolvedValue({
        user_id,
        email: `${user_id}@example.com`,
        role,
        is_active: true,
        is_suspended: false,
        deleted_at: null
      } as any);

    it('blocks User A from cancelling User B application', async () => {
      mockActiveUser('user-a');
      jest.spyOn(prisma.serviceApplication, 'findUnique').mockResolvedValue({
        application_id: 'app-b',
        user_id: 'user-b',
        canonical_status: 'SUBMITTED',
        service: { name: 'Income Cert' }
      } as any);

      const res = await request(app)
        .post('/api/v1/applications/app-b/cancel')
        .set('Authorization', `Bearer ${signToken('user-a')}`)
        .send({ reason: 'Changed mind' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('blocks cancelling an already APPROVED application', async () => {
      mockActiveUser('user-a');
      jest.spyOn(prisma.serviceApplication, 'findUnique').mockResolvedValue({
        application_id: 'app-a',
        user_id: 'user-a',
        canonical_status: 'APPROVED',
        service: { name: 'Income Cert' }
      } as any);

      const res = await request(app)
        .post('/api/v1/applications/app-a/cancel')
        .set('Authorization', `Bearer ${signToken('user-a')}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CANNOT_CANCEL');
    });

    it('clones a REJECTED application into a new DRAFT on reapply', async () => {
      mockActiveUser('user-a');
      jest.spyOn(prisma.serviceApplication, 'findUnique').mockResolvedValue({
        application_id: 'app-rej',
        user_id: 'user-a',
        service_id: 'svc-1',
        external_ref: 'SETU-INC-2026-OLD',
        canonical_status: 'REJECTED',
        form_data: JSON.stringify({ full_name: 'A' }),
        service: { code: 'INC-CERT-01', name: 'Income Cert' }
      } as any);
      const createSpy = jest.spyOn(prisma.serviceApplication, 'create').mockResolvedValue({
        application_id: 'app-new-draft',
        canonical_status: 'DRAFT',
        reapplied_from_id: 'app-rej'
      } as any);

      const res = await request(app)
        .post('/api/v1/applications/app-rej/reapply')
        .set('Authorization', `Bearer ${signToken('user-a')}`);

      expect(res.status).toBe(201);
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect((createSpy.mock.calls[0][0] as any).data.reapplied_from_id).toBe('app-rej');
    });

    it('blocks CITIZEN from reviewing applications via admin endpoint', async () => {
      mockActiveUser('user-a', 'CITIZEN');
      const res = await request(app)
        .patch('/api/v1/admin/applications/app-1/review')
        .set('Authorization', `Bearer ${signToken('user-a', 'CITIZEN')}`)
        .send({ status: 'APPROVED', message: 'Trying to self approve' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('requires rejection_reason when admin rejects an application', async () => {
      mockActiveUser('admin-1', 'ADMIN');
      jest.spyOn(prisma.serviceApplication, 'findUnique').mockResolvedValue({
        application_id: 'app-1',
        user_id: 'user-a',
        external_ref: 'SETU-001',
        service: { name: 'Income Cert' }
      } as any);

      const res = await request(app)
        .patch('/api/v1/admin/applications/app-1/review')
        .set('Authorization', `Bearer ${signToken('admin-1', 'ADMIN')}`)
        .send({ status: 'REJECTED', message: 'Documents incomplete' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});
