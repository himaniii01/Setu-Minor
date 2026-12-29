process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_key_that_is_over_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_that_is_over_32_characters_long';
process.env.ALLOWED_ORIGINS = 'http://localhost:3000';
delete process.env.GEMINI_API_KEY;

import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app';
import prisma from '../utils/prisma';

describe('SETU AI Mitra RAG Endpoint', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects overly short messages with 400', async () => {
    const res = await request(app).post('/api/v1/ai/chat').send({ message: 'a' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('retrieves matching services and eligibility rules from DB with source citations', async () => {
    jest.spyOn(prisma.governmentService, 'findMany').mockResolvedValue([
      {
        service_id: 'svc-sch-1',
        code: 'SCH-POST-01',
        name: 'Post-Matric Tuition Fee Reimbursement',
        provider: 'Dept of Higher Education',
        department: 'Higher Education',
        category: 'Education & Scholarships',
        integration_type: 'MOCK_SIMULATION',
        required_documents: 'INCOME_CERTIFICATE, MARKS_MEMO',
        description: 'Tuition fee waiver for eligible students.',
        fee_info: 'No fee',
        processing_time: '30 days'
      }
    ] as any);

    jest.spyOn(prisma.eligibilityRule, 'findMany').mockResolvedValue([
      {
        rule_id: 'rule-1',
        scheme_code: 'SCH-POST-01',
        scheme_title: 'Post-Matric Tuition Fee Reimbursement',
        version: 1,
        benefit: '100% Tuition Fee Waiver',
        description: 'Income and attendance rule.',
        criteria: { max_income: 250000, min_attendance: 75 }
      }
    ] as any);

    const res = await request(app)
      .post('/api/v1/ai/chat')
      .send({ message: 'What are the eligibility rules for post-matric scholarship?', language: 'en' });

    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('RAG_LOCAL_RETRIEVAL');
    expect(res.body.sources.length).toBeGreaterThanOrEqual(1);
    expect(res.body.sources[0].code).toBe('SCH-POST-01');
    expect(res.body.answer).toContain('Post-Matric Tuition Fee Reimbursement');
  });

  it('includes signed-in user application status when asked', async () => {
    jest.spyOn(prisma.governmentService, 'findMany').mockResolvedValue([]);
    jest.spyOn(prisma.eligibilityRule, 'findMany').mockResolvedValue([]);
    const appSpy = jest.spyOn(prisma.serviceApplication, 'findMany').mockResolvedValue([
      {
        external_ref: 'SETU-INC-2026-XYZ',
        canonical_status: 'UNDER_REVIEW',
        service: { name: 'Income Certificate', code: 'INC-CERT-01' }
      }
    ] as any);

    const token = jwt.sign(
      { user_id: 'cit-1', email: 'c@example.com', role: 'CITIZEN', token_type: 'access' },
      process.env.JWT_ACCESS_SECRET!
    );

    const res = await request(app)
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'What is my application status?' });

    expect(res.status).toBe(200);
    expect(appSpy).toHaveBeenCalledWith(expect.objectContaining({ where: { user_id: 'cit-1' } }));
    expect(res.body.answer).toContain('SETU-INC-2026-XYZ');
    expect(res.body.answer).toContain('UNDER_REVIEW');
  });

  it('understands Hinglish queries and responds in Hinglish', async () => {
    jest.spyOn(prisma.governmentService, 'findMany').mockResolvedValue([
      {
        service_id: 'svc-inc-1',
        code: 'INC-CERT-01',
        name: 'Income Certificate',
        provider: 'State Revenue Dept',
        department: 'Revenue Department',
        category: 'Citizen Certificates',
        integration_type: 'MOCK_SIMULATION',
        required_documents: 'IDENTITY_PROOF, ADDRESS_PROOF',
        description: 'Official income certificate.'
      }
    ] as any);
    jest.spyOn(prisma.eligibilityRule, 'findMany').mockResolvedValue([]);

    const res = await request(app)
      .post('/api/v1/ai/chat')
      .send({ message: 'aay praman patra ke liye kya dastavez chahiye?' });

    expect(res.status).toBe(200);
    expect(res.body.detectedLanguage).toBe('hinglish');
    expect(res.body.sources.some((s: any) => s.code === 'INC-CERT-01')).toBe(true);
    expect(res.body.answer).toContain('Income Certificate');
  });

  it('understands Hindi Devanagari queries and responds in Hindi', async () => {
    jest.spyOn(prisma.governmentService, 'findMany').mockResolvedValue([
      {
        service_id: 'svc-kisan-1',
        code: 'AGR-KSN-01',
        name: 'Farmer Income Support (PM-KISAN Screening)',
        provider: 'Agriculture Dept',
        department: 'Agriculture',
        category: 'Agriculture & Farmers Welfare',
        integration_type: 'PUBLIC_OPEN_DATA',
        required_documents: 'IDENTITY_PROOF, LAND_TITLE',
        description: 'Farmer income support.'
      }
    ] as any);
    jest.spyOn(prisma.eligibilityRule, 'findMany').mockResolvedValue([]);

    const res = await request(app)
      .post('/api/v1/ai/chat')
      .send({ message: 'किसान योजना की पात्रता बताओ' });

    expect(res.status).toBe(200);
    expect(res.body.detectedLanguage).toBe('hi');
    expect(res.body.sources.some((s: any) => s.code === 'AGR-KSN-01')).toBe(true);
  });
});
