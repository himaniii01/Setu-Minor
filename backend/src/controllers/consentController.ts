import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';
import { logAuditEvent } from '../middlewares/auditMiddleware';

export const grantConsent = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { recipient_service_id, purpose, requested_fields, expiry_days = 90 } = req.body;

    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const service = await prisma.governmentService.findUnique({
      where: { service_id: recipient_service_id }
    });

    if (!service) {
      return sendStandardError(res, 404, 'NOT_FOUND', 'Recipient service not found');
    }

    const expiresAt = new Date(Date.now() + expiry_days * 24 * 60 * 60 * 1000);
    const fieldsJson = typeof requested_fields === 'string' ? requested_fields : JSON.stringify(requested_fields);

    const consent = await prisma.$transaction(async (tx) => {
      const created = await tx.consentRecord.create({
        data: {
          user_id: userId,
          recipient_service_id,
          purpose,
          requested_fields: fieldsJson,
          status: 'GRANTED',
          expires_at: expiresAt
        },
        include: { service: true }
      });

      await tx.notification.create({
        data: {
          user_id: userId,
          type: 'INFO',
          title: 'Consent Granted',
          message: `You authorized ${service.name} to access selected profile fields until ${expiresAt.toISOString().slice(0, 10)}.`
        }
      });

      return created;
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-consent';
    await logAuditEvent(`user:${userId}`, 'CONSENT_GRANTED', `consent:${consent.consent_id}`, traceId, {
      recipient: service.name,
      purpose,
      expires_at: expiresAt.toISOString()
    });

    return res.status(201).json({
      message: 'Explicit consent granted successfully',
      consent
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getConsents = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const consents = await prisma.consentRecord.findMany({
      where: { user_id: userId },
      include: {
        service: true,
        applications: {
          select: {
            application_id: true,
            external_ref: true,
            canonical_status: true,
            created_at: true
          }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    const now = Date.now();
    return res.json({
      consents: consents.map((c) => ({
        ...c,
        effective_status: c.status === 'GRANTED' && c.expires_at.getTime() < now ? 'EXPIRED' : c.status
      }))
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const revokeConsent = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;

    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const existingConsent = await prisma.consentRecord.findFirst({
      where: { consent_id: id, user_id: userId }
    });

    if (!existingConsent) {
      return sendStandardError(res, 404, 'NOT_FOUND', 'Consent record not found');
    }

    const updatedConsent = await prisma.consentRecord.update({
      where: { consent_id: id },
      data: { status: 'REVOKED', revoked_at: new Date() },
      include: { service: true }
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-revoke';
    await logAuditEvent(`user:${userId}`, 'CONSENT_REVOKED', `consent:${id}`, traceId, {
      recipient: updatedConsent.service.name
    });

    return res.json({
      message: 'Consent revoked successfully. Future gateway access for this service is blocked.',
      consent: updatedConsent
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const denyConsent = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const existing = await prisma.consentRecord.findFirst({
      where: { consent_id: id, user_id: userId }
    });
    if (!existing) return sendStandardError(res, 404, 'NOT_FOUND', 'Consent record not found');

    const updated = await prisma.consentRecord.update({
      where: { consent_id: id },
      data: { status: 'DENIED' },
      include: { service: true }
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-deny';
    await logAuditEvent(`user:${userId}`, 'CONSENT_DENIED', `consent:${id}`, traceId);

    return res.json({ message: 'Consent request denied', consent: updated });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const renewConsent = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;
    const { expiry_days = 90 } = req.body;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const previous = await prisma.consentRecord.findFirst({
      where: { consent_id: id, user_id: userId },
      include: { service: true }
    });
    if (!previous) return sendStandardError(res, 404, 'NOT_FOUND', 'Consent record not found');

    const expiresAt = new Date(Date.now() + expiry_days * 24 * 60 * 60 * 1000);
    const renewed = await prisma.consentRecord.create({
      data: {
        user_id: userId,
        recipient_service_id: previous.recipient_service_id,
        purpose: previous.purpose,
        requested_fields: previous.requested_fields,
        status: 'GRANTED',
        expires_at: expiresAt,
        renewed_from_id: previous.consent_id
      },
      include: { service: true }
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-renew';
    await logAuditEvent(`user:${userId}`, 'CONSENT_RENEWED', `consent:${renewed.consent_id}`, traceId, {
      renewed_from: previous.consent_id,
      expires_at: expiresAt.toISOString()
    });

    return res.status(201).json({ message: 'Consent renewed successfully', consent: renewed });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const adminListConsents = async (req: AuthRequest, res: Response) => {
  try {
    const { status, service_id } = req.query;
    const where: any = {};
    if (status) where.status = status as string;
    if (service_id) where.recipient_service_id = service_id as string;

    const consents = await prisma.consentRecord.findMany({
      where,
      include: {
        service: { select: { name: true, code: true } },
        user: { select: { user_id: true, email: true } }
      },
      orderBy: { created_at: 'desc' },
      take: 100
    });

    return res.json({ count: consents.length, consents });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
