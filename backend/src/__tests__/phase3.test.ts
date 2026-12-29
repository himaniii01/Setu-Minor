process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_key_that_is_over_32_characters_long';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_that_is_over_32_characters_long';
process.env.ENCRYPTION_KEY = 'test_encryption_key_that_is_over_32_characters_long';
process.env.ALLOWED_ORIGINS = 'http://localhost:3000';

import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app';
import prisma from '../utils/prisma';
import { verifyMagicBytes } from '../services/storageService';
import { scanFileBuffer } from '../services/malwareScanner';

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

describe('Phase 3: Document Vault, DigiLocker & Consent Lifecycle', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('File Magic Bytes & Malware Screening', () => {
    it('validates real PDF/JPG/PNG headers and rejects spoofed content', () => {
      expect(verifyMagicBytes(Buffer.from('%PDF-1.4\nhello'), 'application/pdf')).toBe(true);
      expect(verifyMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBe(true);
      expect(verifyMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png')).toBe(true);
      expect(verifyMagicBytes(Buffer.from('not really a pdf'), 'application/pdf')).toBe(false);
    });

    it('quarantines EICAR test string and MZ executable headers', async () => {
      const eicar = Buffer.from(
        '%PDF-1.4\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'
      );
      expect((await scanFileBuffer(eicar, 'test.pdf')).status).toBe('QUARANTINED');
      expect((await scanFileBuffer(Buffer.from([0x4d, 0x5a, 0x90, 0x00]), 'fake.pdf')).status).toBe('QUARANTINED');
      expect((await scanFileBuffer(Buffer.from('%PDF-1.4\nclean content'), 'ok.pdf')).status).toBe('CLEAN');
    });
  });

  describe('Document Vault Security', () => {
    it('rejects upload when file contents do not match PDF magic bytes', async () => {
      mockActiveUser('user-a');
      const res = await request(app)
        .post('/api/v1/documents')
        .set('Authorization', `Bearer ${signToken('user-a')}`)
        .field('type', 'INCOME_CERTIFICATE')
        .attach('file', Buffer.from('fake-pdf-body'), {
          filename: 'spoof.pdf',
          contentType: 'application/pdf'
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('FILE_CONTENT_MISMATCH');
    });

    it('quarantines and rejects upload containing EICAR malware test signature', async () => {
      mockActiveUser('user-a');
      jest.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as any);
      const eicar = Buffer.from(
        '%PDF-1.4\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'
      );
      const res = await request(app)
        .post('/api/v1/documents')
        .set('Authorization', `Bearer ${signToken('user-a')}`)
        .field('type', 'INCOME_CERTIFICATE')
        .attach('file', eicar, {
          filename: 'eicar.pdf',
          contentType: 'application/pdf'
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('MALWARE_DETECTED');
    });

    it('blocks User A from downloading User B document', async () => {
      mockActiveUser('user-a');
      jest.spyOn(prisma.document, 'findFirst').mockResolvedValue({
        document_id: 'doc-b',
        user_id: 'user-b',
        mime_type: 'application/pdf',
        original_filename: 'secret.pdf',
        storage_uri: 'private://vault/secret.pdf'
      } as any);

      const res = await request(app)
        .get('/api/v1/documents/doc-b/download')
        .set('Authorization', `Bearer ${signToken('user-a')}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('DigiLocker & Consent Controls', () => {
    it('requires explicit consent when connecting DigiLocker', async () => {
      mockActiveUser('user-a');
      const res = await request(app)
        .post('/api/v1/documents/digilocker/connect')
        .set('Authorization', `Bearer ${signToken('user-a')}`)
        .send({ consent_granted: false });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('blocks DigiLocker document retrieval when not connected', async () => {
      mockActiveUser('user-a');
      jest.spyOn(prisma.digiLockerConnection, 'findUnique').mockResolvedValue(null);

      const res = await request(app)
        .get('/api/v1/documents/digilocker')
        .set('Authorization', `Bearer ${signToken('user-a')}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('DIGILOCKER_NOT_CONNECTED');
    });

    it('returns 401 when DigiLocker authorization is expired', async () => {
      mockActiveUser('user-a');
      jest.spyOn(prisma.digiLockerConnection, 'findUnique').mockResolvedValue({
        connection_id: 'conn-1',
        user_id: 'user-a',
        status: 'CONNECTED',
        integration_mode: 'MOCK_SIMULATION',
        expires_at: new Date(Date.now() - 60_000)
      } as any);
      jest.spyOn(prisma.digiLockerConnection, 'update').mockResolvedValue({} as any);

      const res = await request(app)
        .get('/api/v1/documents/digilocker')
        .set('Authorization', `Bearer ${signToken('user-a')}`);

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('DIGILOCKER_AUTH_EXPIRED');
    });

    it('blocks CITIZEN from admin consent monitoring', async () => {
      mockActiveUser('user-a', 'CITIZEN');
      const res = await request(app)
        .get('/api/v1/admin/consents')
        .set('Authorization', `Bearer ${signToken('user-a', 'CITIZEN')}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });
});
