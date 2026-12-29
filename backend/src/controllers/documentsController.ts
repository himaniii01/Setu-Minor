import { Response } from 'express';
import multer from 'multer';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';
import { logAuditEvent } from '../middlewares/auditMiddleware';
import { encryptSensitive } from '../utils/crypto';
import {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  verifyMagicBytes,
  savePrivateObject,
  readPrivateObject,
  deletePrivateObject
} from '../services/storageService';
import { scanFileBuffer } from '../services/malwareScanner';
import {
  exchangeDigiLockerAuth,
  fetchDigiLockerDocuments
} from '../services/digilockerAdapter';

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new Error('Only PDF, JPG, and PNG files are allowed.'));
    }
    cb(null, true);
  }
});

export const getDocuments = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const documents = await prisma.document.findMany({
      where: { user_id: userId, deleted_at: null },
      include: {
        verifications: { orderBy: { verified_at: 'desc' }, take: 3 }
      },
      orderBy: { created_at: 'desc' }
    });

    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    return res.json({
      documents: documents.map((d) => ({
        ...d,
        is_expired: d.expiry ? d.expiry.getTime() < now : false,
        expiring_soon: d.expiry
          ? d.expiry.getTime() >= now && d.expiry.getTime() - now <= thirtyDaysMs
          : false
      }))
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const uploadDocument = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const file = (req as any).file as Express.Multer.File | undefined;
    const { type, expiry, issuer } = req.body;

    if (!type || typeof type !== 'string' || type.trim().length < 2) {
      return sendStandardError(res, 400, 'VALIDATION_ERROR', 'Document type is required');
    }

    if (!file) {
      return sendStandardError(res, 400, 'FILE_REQUIRED', 'Please attach a PDF, JPG, or PNG file');
    }

    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return sendStandardError(res, 400, 'INVALID_FILE_TYPE', 'Only PDF, JPG, and PNG files are permitted');
    }

    if (!verifyMagicBytes(file.buffer, file.mimetype)) {
      return sendStandardError(
        res,
        400,
        'FILE_CONTENT_MISMATCH',
        'File contents do not match the declared file type.'
      );
    }

    const scanResult = await scanFileBuffer(file.buffer, file.originalname);
    if (scanResult.status === 'QUARANTINED') {
      const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-doc-scan';
      await logAuditEvent(`user:${userId}`, 'DOCUMENT_QUARANTINED', 'document:upload', traceId, {
        engine: scanResult.engine,
        reason: scanResult.reason
      });
      return sendStandardError(
        res,
        400,
        'MALWARE_DETECTED',
        'Upload rejected by security screening.'
      );
    }

    const stored = await savePrivateObject(file.buffer, file.mimetype);
    const parsedExpiry = expiry ? new Date(expiry) : null;

    const document = await prisma.document.create({
      data: {
        user_id: userId,
        type: type.trim().toUpperCase(),
        original_filename: file.originalname.slice(0, 255),
        mime_type: file.mimetype,
        size_bytes: stored.sizeBytes,
        storage_provider: stored.storageProvider,
        storage_uri: stored.storageUri,
        checksum: stored.checksum,
        scan_status: scanResult.status,
        verification_status: 'PENDING',
        issuer: issuer?.trim() || null,
        source: 'UPLOAD',
        expiry: parsedExpiry && !isNaN(parsedExpiry.getTime()) ? parsedExpiry : null
      }
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-doc-up';
    await logAuditEvent(`user:${userId}`, 'DOCUMENT_UPLOADED', `document:${document.document_id}`, traceId, {
      type: document.type,
      mime_type: document.mime_type,
      size_bytes: document.size_bytes,
      scan_status: document.scan_status
    });

    return res.status(201).json({
      message: 'Document uploaded securely to your private vault (pending verification)',
      document
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

const serveDocument = async (req: AuthRequest, res: Response, disposition: 'inline' | 'attachment') => {
  try {
    const userId = req.user?.user_id;
    const role = req.user?.role;
    const { id } = req.params;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const doc = await prisma.document.findFirst({
      where: { document_id: id, deleted_at: null }
    });
    if (!doc) return sendStandardError(res, 404, 'NOT_FOUND', 'Document not found');

    const isPrivileged = role === 'ADMIN' || role === 'DEPARTMENT_OPERATOR';
    if (doc.user_id !== userId && !isPrivileged) {
      return sendStandardError(res, 403, 'FORBIDDEN', 'You do not have permission to access this document');
    }

    const buffer = await readPrivateObject(doc.storage_uri);
    res.setHeader('Content-Type', doc.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(doc.original_filename)}"`);
    return res.send(buffer);
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      return sendStandardError(res, 404, 'FILE_NOT_FOUND', 'Stored file is unavailable');
    }
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const previewDocument = (req: AuthRequest, res: Response) => serveDocument(req, res, 'inline');
export const downloadDocument = (req: AuthRequest, res: Response) => serveDocument(req, res, 'attachment');

export const deleteDocument = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const doc = await prisma.document.findFirst({
      where: { document_id: id, user_id: userId, deleted_at: null }
    });

    if (!doc) return sendStandardError(res, 404, 'NOT_FOUND', 'Document not found');

    await prisma.document.update({
      where: { document_id: id },
      data: { deleted_at: new Date() }
    });

    await deletePrivateObject(doc.storage_uri);

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-doc-del';
    await logAuditEvent(`user:${userId}`, 'DOCUMENT_DELETED', `document:${id}`, traceId, { type: doc.type });

    return res.json({ message: 'Document removed from private vault' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

// Admin Verification Workflow
export const adminListDocuments = async (req: AuthRequest, res: Response) => {
  try {
    const { status } = req.query;
    const where: any = { deleted_at: null };
    if (status) where.verification_status = status as string;

    const documents = await prisma.document.findMany({
      where,
      include: {
        user: { select: { user_id: true, email: true, profile: { select: { full_name: true } } } },
        verifications: { orderBy: { verified_at: 'desc' }, take: 1 }
      },
      orderBy: { created_at: 'desc' },
      take: 100
    });

    return res.json({ count: documents.length, documents });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const adminReviewDocument = async (req: AuthRequest, res: Response) => {
  try {
    const reviewerId = req.user?.user_id;
    const { id } = req.params;
    const { status, remarks } = req.body;

    const doc = await prisma.document.findFirst({ where: { document_id: id, deleted_at: null } });
    if (!doc) return sendStandardError(res, 404, 'NOT_FOUND', 'Document not found');

    const [updatedDoc, review] = await prisma.$transaction([
      prisma.document.update({
        where: { document_id: id },
        data: { verification_status: status }
      }),
      prisma.documentVerification.create({
        data: {
          document_id: id,
          reviewer_id: reviewerId || null,
          status,
          remarks: remarks || null
        }
      }),
      prisma.notification.create({
        data: {
          user_id: doc.user_id,
          type: status === 'VERIFIED' ? 'SUCCESS' : status === 'REJECTED' ? 'WARNING' : 'INFO',
          title: `Document ${status}`,
          message: `Your document (${doc.type}) verification status is now ${status}.${remarks ? ` Remarks: ${remarks}` : ''}`
        }
      })
    ]);

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-doc-rev';
    await logAuditEvent(`admin:${reviewerId}`, 'DOCUMENT_REVIEWED', `document:${id}`, traceId, { status });

    return res.json({ message: `Document marked as ${status}`, document: updatedDoc, verification: review });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

// DigiLocker Integration Endpoints
export const connectDigiLocker = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const { scopes } = req.body;
    const auth = await exchangeDigiLockerAuth(scopes);

    const connection = await prisma.digiLockerConnection.upsert({
      where: { user_id: userId },
      update: {
        status: 'CONNECTED',
        integration_mode: auth.mode,
        access_token_encrypted: encryptSensitive(auth.accessToken),
        refresh_token_encrypted: encryptSensitive(auth.refreshToken),
        scopes: JSON.stringify(auth.scopes),
        expires_at: auth.expiresAt,
        revoked_at: null
      },
      create: {
        user_id: userId,
        status: 'CONNECTED',
        integration_mode: auth.mode,
        access_token_encrypted: encryptSensitive(auth.accessToken),
        refresh_token_encrypted: encryptSensitive(auth.refreshToken),
        scopes: JSON.stringify(auth.scopes),
        expires_at: auth.expiresAt
      },
      select: {
        connection_id: true,
        status: true,
        integration_mode: true,
        scopes: true,
        expires_at: true,
        created_at: true
      }
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-dl-conn';
    await logAuditEvent(`user:${userId}`, 'DIGILOCKER_CONNECTED', `digilocker:${connection.connection_id}`, traceId, {
      integration_mode: connection.integration_mode,
      scopes
    });

    return res.json({
      message:
        connection.integration_mode === 'MOCK_SIMULATION'
          ? 'Connected to DigiLocker Mock Simulation (not official DigiLocker).'
          : 'Connected to DigiLocker Sandbox.',
      connection
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getDigiLockerStatus = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const connection = await prisma.digiLockerConnection.findUnique({
      where: { user_id: userId },
      select: {
        connection_id: true,
        status: true,
        integration_mode: true,
        scopes: true,
        expires_at: true,
        revoked_at: true
      }
    });

    if (!connection) {
      return res.json({ connected: false, status: 'DISCONNECTED', connection: null });
    }

    const isExpired = connection.expires_at ? connection.expires_at < new Date() : false;
    return res.json({
      connected: connection.status === 'CONNECTED' && !isExpired,
      status: isExpired && connection.status === 'CONNECTED' ? 'EXPIRED' : connection.status,
      connection
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getDigiLockerDocs = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const connection = await prisma.digiLockerConnection.findUnique({
      where: { user_id: userId }
    });

    if (!connection || connection.status !== 'CONNECTED') {
      return sendStandardError(
        res,
        403,
        'DIGILOCKER_NOT_CONNECTED',
        'Connect your DigiLocker account with explicit consent before fetching documents.'
      );
    }

    if (connection.expires_at && connection.expires_at < new Date()) {
      await prisma.digiLockerConnection.update({
        where: { user_id: userId },
        data: { status: 'EXPIRED' }
      });
      return sendStandardError(
        res,
        401,
        'DIGILOCKER_AUTH_EXPIRED',
        'DigiLocker authorization has expired. Please reconnect.'
      );
    }

    const profile = await prisma.citizenProfile.findUnique({ where: { user_id: userId } });
    const citId = profile?.prototype_cit_id || userId;
    const docs = await fetchDigiLockerDocuments(citId, connection.integration_mode);

    return res.json(docs);
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const disconnectDigiLocker = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const existing = await prisma.digiLockerConnection.findUnique({ where: { user_id: userId } });
    if (!existing) {
      return res.json({ message: 'DigiLocker is already disconnected' });
    }

    await prisma.digiLockerConnection.update({
      where: { user_id: userId },
      data: {
        status: 'REVOKED',
        access_token_encrypted: null,
        refresh_token_encrypted: null,
        revoked_at: new Date()
      }
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-dl-rev';
    await logAuditEvent(`user:${userId}`, 'DIGILOCKER_REVOKED', `digilocker:${existing.connection_id}`, traceId);

    return res.json({ message: 'DigiLocker access revoked and tokens cleared' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
