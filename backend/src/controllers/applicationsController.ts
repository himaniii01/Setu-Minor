import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';
import { logAuditEvent } from '../middlewares/auditMiddleware';
import {
  submitEdistrictIncomeCertificate,
  submitScholarshipApplication,
  submitMunicipalBirthRegistration
} from '../connectors';

const CANCELLABLE_STATES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'FAILED_SYNC'];
const REAPPLIABLE_STATES = ['REJECTED', 'CANCELLED'];

const generateExternalRef = (serviceCode: string) => {
  const shortCode = serviceCode.slice(0, 3).toUpperCase();
  const suffix = uuidv4().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `SETU-${shortCode}-${new Date().getFullYear()}-${suffix}`;
};

export const saveDraft = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const { application_id, service_id, form_data = {} } = req.body;

    const service = await prisma.governmentService.findUnique({ where: { service_id } });
    if (!service) return sendStandardError(res, 404, 'NOT_FOUND', 'Target service not found');

    if (application_id) {
      const existing = await prisma.serviceApplication.findUnique({ where: { application_id } });
      if (!existing) return sendStandardError(res, 404, 'NOT_FOUND', 'Draft application not found');
      if (existing.user_id !== userId) {
        return sendStandardError(res, 403, 'FORBIDDEN', 'You do not have permission to edit this draft');
      }
      if (existing.canonical_status !== 'DRAFT') {
        return sendStandardError(res, 400, 'INVALID_STATE', 'Only draft applications can be edited');
      }

      const updated = await prisma.serviceApplication.update({
        where: { application_id },
        data: { form_data: JSON.stringify(form_data) },
        include: { service: true, statuses: { orderBy: { created_at: 'asc' } } }
      });

      return res.json({ message: 'Draft updated successfully', application: updated });
    }

    const draft = await prisma.serviceApplication.create({
      data: {
        user_id: userId,
        service_id,
        external_ref: generateExternalRef(service.code),
        canonical_status: 'DRAFT',
        idempotency_key: `draft-${uuidv4()}`,
        form_data: JSON.stringify(form_data),
        statuses: {
          create: {
            canonical_status: 'DRAFT',
            provider_status: 'DRAFT',
            source: 'SETU',
            message: 'Application saved as draft.'
          }
        }
      },
      include: { service: true, statuses: { orderBy: { created_at: 'asc' } } }
    });

    return res.status(201).json({ message: 'Draft saved successfully', application: draft });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const submitApplication = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { application_id, service_id, consent_id, idempotency_key, form_data } = req.body;
    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-app-sub';

    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');
    if (!service_id || !idempotency_key) {
      return sendStandardError(res, 400, 'VALIDATION_ERROR', 'Service ID and Idempotency Key are required');
    }

    // 1. Check Idempotency Key (scoped safely)
    const existingIdem = await prisma.serviceApplication.findUnique({
      where: { idempotency_key },
      include: { service: true, statuses: true }
    });

    if (existingIdem) {
      if (existingIdem.user_id !== userId) {
        return sendStandardError(res, 409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key already used');
      }
      return res.status(200).json({
        message: 'Application retrieved via Idempotency Key (No duplicate submitted)',
        isDuplicatePrevented: true,
        application: existingIdem
      });
    }

    // 2. If submitting an existing draft, verify ownership
    let draftToPromote: any = null;
    if (application_id) {
      draftToPromote = await prisma.serviceApplication.findUnique({ where: { application_id } });
      if (!draftToPromote) return sendStandardError(res, 404, 'NOT_FOUND', 'Draft application not found');
      if (draftToPromote.user_id !== userId) {
        return sendStandardError(res, 403, 'FORBIDDEN', 'You do not have permission to submit this draft');
      }
      if (draftToPromote.canonical_status !== 'DRAFT') {
        return sendStandardError(res, 400, 'INVALID_STATE', 'Application is not in DRAFT state');
      }
    }

    // 3. Validate Service
    const service = await prisma.governmentService.findUnique({
      where: { service_id },
      include: { api_registry: true }
    });

    if (!service) {
      return sendStandardError(res, 404, 'NOT_FOUND', 'Target service not found');
    }

    // 4. Verify Active Consent
    const consentRecord = consent_id
      ? await prisma.consentRecord.findFirst({
          where: {
            consent_id,
            user_id: userId,
            recipient_service_id: service_id,
            status: 'GRANTED'
          }
        })
      : await prisma.consentRecord.findFirst({
          where: {
            user_id: userId,
            recipient_service_id: service_id,
            status: 'GRANTED'
          }
        });

    if (!consentRecord || consentRecord.expires_at < new Date()) {
      await logAuditEvent(`user:${userId}`, 'GATEWAY_BLOCKED_NO_CONSENT', `service:${service_id}`, traceId, {
        service_name: service.name
      });
      return sendStandardError(
        res,
        403,
        'GATEWAY_CONSENT_REQUIRED',
        'Valid active citizen consent is required before routing request through SETU gateway.'
      );
    }

    // 5. Route to Connector Adapter
    const simulateFailure = service.api_registry?.simulate_failure || false;
    let connectorRes;
    const startMs = Date.now();

    if (service.code.startsWith('INC-CERT') || service.code.startsWith('RES-CERT') || service.code.startsWith('CST-CERT')) {
      connectorRes = await submitEdistrictIncomeCertificate(form_data, simulateFailure);
    } else if (service.code.startsWith('SCH-')) {
      connectorRes = await submitScholarshipApplication(form_data, simulateFailure);
    } else if (service.code.startsWith('MNC-BRT')) {
      connectorRes = await submitMunicipalBirthRegistration(form_data, simulateFailure);
    } else {
      const externalRef = generateExternalRef(service.code);
      connectorRes = {
        success: !simulateFailure,
        externalRef,
        providerStatus: simulateFailure ? 'TIMEOUT' : 'RECEIVED',
        normalized: {
          externalApplicationRef: externalRef,
          canonicalStatus: (simulateFailure ? 'FAILED_SYNC' : 'SUBMITTED') as any,
          statusMessage: simulateFailure
            ? 'Pending synchronization: Service provider endpoint timed out.'
            : 'Application received and registered at central provider node.',
          source: service.provider,
          integrationType: service.integration_type,
          providerStatus: simulateFailure ? 'TIMEOUT' : 'RECEIVED'
        }
      };
    }

    const latencyMs = Date.now() - startMs;

    // 6. Persist API Transaction, Application, Status, Notification & Activity atomically
    const application = await prisma.$transaction(async (tx) => {
      if (service.api_registry_id) {
        await tx.aPITransaction.create({
          data: {
            trace_id: traceId,
            api_registry_id: service.api_registry_id,
            redacted_request_hash: `hash_${Date.now()}`,
            response_status: connectorRes.success ? 200 : 504,
            latency_ms: latencyMs,
            outcome: connectorRes.success ? 'SUCCESS' : 'TIMEOUT'
          }
        });
      }

      let savedApp;
      if (draftToPromote) {
        savedApp = await tx.serviceApplication.update({
          where: { application_id: draftToPromote.application_id },
          data: {
            external_ref: connectorRes.externalRef,
            canonical_status: connectorRes.normalized.canonicalStatus,
            consent_id: consentRecord.consent_id,
            idempotency_key,
            submitted_at: new Date(),
            form_data: JSON.stringify(form_data || {}),
            statuses: {
              create: {
                canonical_status: connectorRes.normalized.canonicalStatus,
                provider_status: connectorRes.providerStatus,
                source: connectorRes.normalized.source,
                message: connectorRes.normalized.statusMessage
              }
            }
          },
          include: { service: true, statuses: { orderBy: { created_at: 'asc' } }, consent: true }
        });
      } else {
        savedApp = await tx.serviceApplication.create({
          data: {
            user_id: userId,
            service_id,
            external_ref: connectorRes.externalRef,
            canonical_status: connectorRes.normalized.canonicalStatus,
            consent_id: consentRecord.consent_id,
            idempotency_key,
            submitted_at: new Date(),
            form_data: JSON.stringify(form_data || {}),
            statuses: {
              create: {
                canonical_status: connectorRes.normalized.canonicalStatus,
                provider_status: connectorRes.providerStatus,
                source: connectorRes.normalized.source,
                message: connectorRes.normalized.statusMessage
              }
            }
          },
          include: { service: true, statuses: { orderBy: { created_at: 'asc' } }, consent: true }
        });
      }

      await tx.notification.create({
        data: {
          user_id: userId,
          type: connectorRes.success ? 'SUCCESS' : 'WARNING',
          title: connectorRes.success ? 'Application Submitted' : 'Pending Synchronization',
          message: `Application ${connectorRes.externalRef} for ${service.name}: ${connectorRes.normalized.statusMessage}`
        }
      });

      await tx.activityLog.create({
        data: {
          user_id: userId,
          action: 'APPLICATION_SUBMITTED',
          entity_type: 'application',
          entity_id: savedApp.application_id,
          summary: `Submitted ${service.name} (${connectorRes.externalRef})`
        }
      });

      return savedApp;
    });

    await logAuditEvent(`user:${userId}`, 'APPLICATION_SUBMITTED', `application:${application.application_id}`, traceId, {
      external_ref: connectorRes.externalRef,
      canonical_status: connectorRes.normalized.canonicalStatus,
      integration_type: service.integration_type
    });

    return res.status(201).json({
      message: 'Application processed through SETU interoperability gateway',
      traceId,
      application
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getApplications = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const { status } = req.query;
    const where: any = { user_id: userId };
    if (status) where.canonical_status = status as string;

    const applications = await prisma.serviceApplication.findMany({
      where,
      include: {
        service: { include: { api_registry: true } },
        statuses: { orderBy: { created_at: 'asc' } },
        consent: true
      },
      orderBy: { created_at: 'desc' }
    });

    return res.json({ applications });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getApplicationById = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const role = req.user?.role;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const { id } = req.params;
    const application = await prisma.serviceApplication.findUnique({
      where: { application_id: id },
      include: {
        service: { include: { api_registry: true } },
        statuses: { orderBy: { created_at: 'asc' } },
        consent: true
      }
    });

    if (!application) {
      return sendStandardError(res, 404, 'NOT_FOUND', 'Application not found');
    }

    const isPrivileged = role === 'ADMIN' || role === 'DEPARTMENT_OPERATOR';
    if (application.user_id !== userId && !isPrivileged) {
      return sendStandardError(res, 403, 'FORBIDDEN', 'You do not have permission to access this application');
    }

    return res.json({ application });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const trackByReference = async (req: AuthRequest, res: Response) => {
  try {
    const ref = (req.query.ref as string) || (req.params.ref as string);

    if (!ref) {
      return sendStandardError(res, 400, 'VALIDATION_ERROR', 'Application reference number is required');
    }

    const application = await prisma.serviceApplication.findFirst({
      where: { external_ref: ref.trim() },
      include: {
        service: {
          select: {
            service_id: true,
            code: true,
            name: true,
            provider: true,
            category: true,
            integration_type: true
          }
        },
        statuses: { orderBy: { created_at: 'asc' } }
      }
    });

    if (!application) {
      return sendStandardError(res, 404, 'NOT_FOUND', `No application found with reference number "${ref}"`);
    }

    const isOwnerOrPrivileged =
      req.user &&
      (req.user.user_id === application.user_id ||
        req.user.role === 'ADMIN' ||
        req.user.role === 'DEPARTMENT_OPERATOR');

    if (!isOwnerOrPrivileged) {
      return res.json({
        application: {
          external_ref: application.external_ref,
          canonical_status: application.canonical_status,
          service: application.service,
          statuses: application.statuses,
          created_at: application.created_at,
          updated_at: application.updated_at
        }
      });
    }

    return res.json({ application });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const cancelApplication = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;
    const reason = req.body?.reason || 'Cancelled by citizen';
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const application = await prisma.serviceApplication.findUnique({
      where: { application_id: id },
      include: { service: true }
    });

    if (!application) return sendStandardError(res, 404, 'NOT_FOUND', 'Application not found');
    if (application.user_id !== userId) {
      return sendStandardError(res, 403, 'FORBIDDEN', 'You do not have permission to cancel this application');
    }
    if (!CANCELLABLE_STATES.includes(application.canonical_status)) {
      return sendStandardError(
        res,
        400,
        'CANNOT_CANCEL',
        `Applications in status ${application.canonical_status} cannot be cancelled.`
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const app = await tx.serviceApplication.update({
        where: { application_id: id },
        data: { canonical_status: 'CANCELLED', cancelled_at: new Date() },
        include: { service: true, statuses: { orderBy: { created_at: 'asc' } } }
      });

      await tx.applicationStatus.create({
        data: {
          application_id: id,
          canonical_status: 'CANCELLED',
          provider_status: 'CANCELLED_BY_APPLICANT',
          source: 'SETU',
          message: reason
        }
      });

      await tx.notification.create({
        data: {
          user_id: userId,
          type: 'INFO',
          title: 'Application Cancelled',
          message: `Your application ${application.external_ref} (${application.service.name}) has been cancelled.`
        }
      });

      return app;
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-app-cancel';
    await logAuditEvent(`user:${userId}`, 'APPLICATION_CANCELLED', `application:${id}`, traceId, { reason });

    return res.json({ message: 'Application cancelled successfully', application: updated });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const reapplyApplication = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const prev = await prisma.serviceApplication.findUnique({
      where: { application_id: id },
      include: { service: true }
    });

    if (!prev) return sendStandardError(res, 404, 'NOT_FOUND', 'Application not found');
    if (prev.user_id !== userId) {
      return sendStandardError(res, 403, 'FORBIDDEN', 'You do not have permission to reapply for this application');
    }
    if (!REAPPLIABLE_STATES.includes(prev.canonical_status)) {
      return sendStandardError(
        res,
        400,
        'CANNOT_REAPPLY',
        `Reapplication is only allowed for REJECTED or CANCELLED applications.`
      );
    }

    const newDraft = await prisma.serviceApplication.create({
      data: {
        user_id: userId,
        service_id: prev.service_id,
        external_ref: generateExternalRef(prev.service.code),
        canonical_status: 'DRAFT',
        idempotency_key: `reapply-${uuidv4()}`,
        form_data: prev.form_data,
        reapplied_from_id: prev.application_id,
        statuses: {
          create: {
            canonical_status: 'DRAFT',
            provider_status: 'REAPPLICATION_DRAFT',
            source: 'SETU',
            message: `Reapplication draft created from ${prev.external_ref}.`
          }
        }
      },
      include: { service: true, statuses: { orderBy: { created_at: 'asc' } } }
    });

    return res.status(201).json({
      message: 'Reapplication draft created successfully',
      application: newDraft
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const refreshStatus = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const role = req.user?.role;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const { id } = req.params;
    const application = await prisma.serviceApplication.findUnique({
      where: { application_id: id },
      include: { service: { include: { api_registry: true } } }
    });

    if (!application) {
      return sendStandardError(res, 404, 'NOT_FOUND', 'Application not found');
    }

    const isPrivileged = role === 'ADMIN' || role === 'DEPARTMENT_OPERATOR';
    if (application.user_id !== userId && !isPrivileged) {
      return sendStandardError(res, 403, 'FORBIDDEN', 'You do not have permission to modify this application');
    }

    const terminalStates = ['APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED', 'DRAFT'];
    if (terminalStates.includes(application.canonical_status)) {
      return res.json({
        message: `Application is in state (${application.canonical_status}). No status refresh needed.`,
        application
      });
    }

    let nextCanonical = application.canonical_status;
    let nextProviderStatus = 'IN_PROCESS';
    let msg = 'Live provider update received.';

    if (application.canonical_status === 'FAILED_SYNC') {
      nextCanonical = 'SUBMITTED';
      nextProviderStatus = 'RECEIVED';
      msg = 'Re-synchronized successfully with endpoint.';
    } else if (application.canonical_status === 'SUBMITTED') {
      nextCanonical = 'UNDER_REVIEW';
      nextProviderStatus = 'PENDING_REVIEW';
      msg = 'Provider updated status: Application assigned to officer review.';
    } else if (application.canonical_status === 'UNDER_REVIEW') {
      nextCanonical = 'APPROVED';
      nextProviderStatus = 'SANCTIONED';
      msg = 'Provider updated status: Application sanctioned successfully.';
    }

    const [newStatusEntry, updatedApp] = await prisma.$transaction([
      prisma.applicationStatus.create({
        data: {
          application_id: id,
          canonical_status: nextCanonical,
          provider_status: nextProviderStatus,
          source: application.service.provider,
          message: msg
        }
      }),
      prisma.serviceApplication.update({
        where: { application_id: id },
        data: { canonical_status: nextCanonical },
        include: { service: true, statuses: { orderBy: { created_at: 'asc' } } }
      })
    ]);

    return res.json({
      message: 'Application status re-synchronized with provider',
      status: newStatusEntry,
      application: updatedApp
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

// Admin / Department Operator review endpoints
export const adminListApplications = async (req: AuthRequest, res: Response) => {
  try {
    const { status, service_id } = req.query;
    const where: any = {};
    if (status) where.canonical_status = status as string;
    if (service_id) where.service_id = service_id as string;

    const applications = await prisma.serviceApplication.findMany({
      where,
      include: {
        service: { select: { name: true, code: true, department: true, category: true } },
        user: { select: { user_id: true, email: true, profile: { select: { full_name: true, prototype_cit_id: true } } } },
        statuses: { orderBy: { created_at: 'desc' }, take: 1 }
      },
      orderBy: { created_at: 'desc' },
      take: 100
    });

    return res.json({ count: applications.length, applications });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const adminReviewApplication = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status, message, rejection_reason } = req.body;

    const application = await prisma.serviceApplication.findUnique({
      where: { application_id: id },
      include: { service: true }
    });
    if (!application) return sendStandardError(res, 404, 'NOT_FOUND', 'Application not found');

    if (status === 'REJECTED' && !rejection_reason) {
      return sendStandardError(res, 400, 'VALIDATION_ERROR', 'rejection_reason is required when rejecting an application');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const app = await tx.serviceApplication.update({
        where: { application_id: id },
        data: {
          canonical_status: status,
          rejection_reason: status === 'REJECTED' ? rejection_reason : null
        },
        include: { service: true, statuses: { orderBy: { created_at: 'asc' } } }
      });

      await tx.applicationStatus.create({
        data: {
          application_id: id,
          canonical_status: status,
          provider_status: `ADMIN_${status}`,
          source: 'SETU_ADMIN_REVIEW',
          message
        }
      });

      await tx.notification.create({
        data: {
          user_id: application.user_id,
          type: status === 'APPROVED' || status === 'COMPLETED' ? 'SUCCESS' : status === 'REJECTED' ? 'WARNING' : 'INFO',
          title: `Application ${status.replace(/_/g, ' ')}`,
          message: `${application.external_ref} (${application.service.name}): ${message}`
        }
      });

      return app;
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-admin-review';
    await logAuditEvent(`admin:${req.user?.user_id}`, 'APPLICATION_REVIEWED', `application:${id}`, traceId, {
      status,
      external_ref: application.external_ref
    });

    return res.json({ message: `Application status updated to ${status}`, application: updated });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
