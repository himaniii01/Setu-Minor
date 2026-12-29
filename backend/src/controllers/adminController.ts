import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';
import { logAuditEvent } from '../middlewares/auditMiddleware';

// Prevents CSV formula injection (=, +, -, @)
const escapeCsvCell = (value: any): string => {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const getAdminOverview = async (_req: AuthRequest, res: Response) => {
  try {
    const [
      totalCitizens,
      totalApplications,
      pendingApplications,
      approvedApplications,
      rejectedApplications,
      pendingDocuments,
      activeConsents,
      totalServices,
      healthyConnectors,
      totalConnectors
    ] = await Promise.all([
      prisma.user.count({ where: { role: 'CITIZEN', deleted_at: null } }),
      prisma.serviceApplication.count(),
      prisma.serviceApplication.count({
        where: { canonical_status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'FAILED_SYNC'] } }
      }),
      prisma.serviceApplication.count({
        where: { canonical_status: { in: ['APPROVED', 'COMPLETED'] } }
      }),
      prisma.serviceApplication.count({ where: { canonical_status: 'REJECTED' } }),
      prisma.document.count({ where: { verification_status: 'PENDING', deleted_at: null } }),
      prisma.consentRecord.count({ where: { status: 'GRANTED', expires_at: { gt: new Date() } } }),
      prisma.governmentService.count(),
      prisma.aPIRegistry.count({ where: { health: 'HEALTHY', simulate_failure: false } }),
      prisma.aPIRegistry.count()
    ]);

    return res.json({
      kpis: {
        total_citizens: totalCitizens,
        total_applications: totalApplications,
        pending_applications: pendingApplications,
        approved_applications: approvedApplications,
        rejected_applications: rejectedApplications,
        pending_documents: pendingDocuments,
        active_consents: activeConsents,
        total_services: totalServices,
        healthy_connectors: healthyConnectors,
        total_connectors: totalConnectors
      }
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const listCitizens = async (req: AuthRequest, res: Response) => {
  try {
    const { search, suspended } = req.query;
    const where: any = { role: 'CITIZEN', deleted_at: null };
    if (suspended === 'true') where.is_suspended = true;
    if (suspended === 'false') where.is_suspended = false;
    if (search) {
      const q = (search as string).trim();
      where.OR = [
        { email: { contains: q, mode: 'insensitive' } },
        { mobile_number: { contains: q } },
        { profile: { full_name: { contains: q, mode: 'insensitive' } } }
      ];
    }

    const users = await prisma.user.findMany({
      where,
      select: {
        user_id: true,
        email: true,
        mobile_number: true,
        role: true,
        is_active: true,
        is_suspended: true,
        is_email_verified: true,
        is_mobile_verified: true,
        last_login_at: true,
        created_at: true,
        profile: {
          select: { full_name: true, prototype_cit_id: true, state: true, district: true }
        },
        _count: { select: { applications: true, documents: true } }
      },
      orderBy: { created_at: 'desc' },
      take: 100
    });

    return res.json({ count: users.length, citizens: users });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const toggleUserSuspension = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { is_suspended } = req.body;

    const target = await prisma.user.findUnique({ where: { user_id: id } });
    if (!target) return sendStandardError(res, 404, 'NOT_FOUND', 'User not found');
    if (target.role === 'ADMIN') {
      return sendStandardError(res, 400, 'CANNOT_SUSPEND_ADMIN', 'Administrator accounts cannot be suspended via this endpoint');
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { user_id: id },
        data: { is_suspended }
      }),
      ...(is_suspended
        ? [
            prisma.userSession.updateMany({
              where: { user_id: id, revoked_at: null },
              data: { revoked_at: new Date() }
            })
          ]
        : [])
    ]);

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-admin-suspend';
    await logAuditEvent(
      `admin:${req.user?.user_id}`,
      is_suspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
      `user:${id}`,
      traceId
    );

    return res.json({
      message: is_suspended ? 'User suspended and active sessions revoked' : 'User suspension lifted',
      is_suspended
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const createService = async (req: AuthRequest, res: Response) => {
  try {
    const data = { ...req.body, official_url: req.body.official_url || null };
    const service = await prisma.governmentService.create({ data });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-svc-create';
    await logAuditEvent(`admin:${req.user?.user_id}`, 'SERVICE_CREATED', `service:${service.service_id}`, traceId, {
      code: service.code
    });

    return res.status(201).json({ message: 'Government service created', service });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const updateService = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const data = { ...req.body };
    if (data.official_url === '') data.official_url = null;

    const service = await prisma.governmentService.update({
      where: { service_id: id },
      data
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-svc-upd';
    await logAuditEvent(`admin:${req.user?.user_id}`, 'SERVICE_UPDATED', `service:${id}`, traceId);

    return res.json({ message: 'Government service updated', service });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getApiRegistries = async (_req: AuthRequest, res: Response) => {
  try {
    const apis = await prisma.aPIRegistry.findMany({
      include: {
        services: { select: { name: true, code: true, integration_type: true } },
        transactions: { take: 5, orderBy: { created_at: 'desc' } }
      }
    });
    return res.json({ apis });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const toggleFailureSimulation = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { simulate_failure, health } = req.body;

    const existing = await prisma.aPIRegistry.findUnique({ where: { api_registry_id: id } });
    if (!existing) return sendStandardError(res, 404, 'NOT_FOUND', 'API Registry not found');

    const updated = await prisma.aPIRegistry.update({
      where: { api_registry_id: id },
      data: {
        ...(simulate_failure !== undefined && { simulate_failure: Boolean(simulate_failure) }),
        ...(health && { health })
      }
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-admin-sim';
    await logAuditEvent(`admin:${req.user?.user_id}`, 'ADMIN_CONNECTOR_TOGGLE', `api:${id}`, traceId, {
      simulate_failure: updated.simulate_failure,
      health: updated.health
    });

    return res.json({
      message: `Connector failure simulation updated for ${updated.service_name}`,
      api: updated
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getHealthMetrics = async (_req: AuthRequest, res: Response) => {
  try {
    const [totalTransactions, successfulTransactions, failedTransactions, apis] = await Promise.all([
      prisma.aPITransaction.count(),
      prisma.aPITransaction.count({ where: { outcome: 'SUCCESS' } }),
      prisma.aPITransaction.count({ where: { outcome: { in: ['FAILURE', 'TIMEOUT'] } } }),
      prisma.aPIRegistry.findMany({
        select: {
          api_registry_id: true,
          service_name: true,
          protocol: true,
          api_version: true,
          environment: true,
          health: true,
          simulate_failure: true,
          last_success_at: true
        }
      })
    ]);

    return res.json({
      metrics: {
        totalGatewayCalls: totalTransactions,
        successCount: successfulTransactions,
        failureCount: failedTransactions,
        overallSuccessRate:
          totalTransactions > 0
            ? ((successfulTransactions / totalTransactions) * 100).toFixed(1) + '%'
            : '100%',
        activeConnectors: apis.length
      },
      connectors: apis
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getApiTransactions = async (req: AuthRequest, res: Response) => {
  try {
    const { outcome, trace_id, api_registry_id } = req.query;
    const where: any = {};
    if (outcome) where.outcome = outcome as string;
    if (trace_id) where.trace_id = trace_id as string;
    if (api_registry_id) where.api_registry_id = api_registry_id as string;

    const transactions = await prisma.aPITransaction.findMany({
      where,
      include: { api_registry: { select: { service_name: true, environment: true, api_version: true } } },
      orderBy: { created_at: 'desc' },
      take: 150
    });

    return res.json({ count: transactions.length, transactions });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getAuditLogs = async (req: AuthRequest, res: Response) => {
  try {
    const { trace_id, actor, search } = req.query;
    const where: any = {};
    if (trace_id) where.trace_id = trace_id as string;
    if (actor) where.actor = { contains: actor as string, mode: 'insensitive' };
    if (search) {
      const q = search as string;
      where.OR = [
        { action: { contains: q, mode: 'insensitive' } },
        { resource: { contains: q, mode: 'insensitive' } },
        { trace_id: { contains: q, mode: 'insensitive' } }
      ];
    }

    const auditLogs = await prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: 150
    });

    return res.json({ count: auditLogs.length, auditLogs });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const exportReport = async (req: AuthRequest, res: Response) => {
  try {
    const type = (req.query.type as string) || 'applications';
    const format = (req.query.format as string) || 'csv';

    if (type === 'audit_logs') {
      const logs = await prisma.auditLog.findMany({ orderBy: { timestamp: 'desc' }, take: 500 });
      if (format === 'json') {
        return res.json({ type, count: logs.length, data: logs });
      }
      const header = ['timestamp', 'actor', 'action', 'resource', 'trace_id'].join(',');
      const rows = logs.map((l) =>
        [l.timestamp.toISOString(), l.actor, l.action, l.resource, l.trace_id].map(escapeCsvCell).join(',')
      );
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="setu_audit_logs.csv"');
      return res.send([header, ...rows].join('\n'));
    }

    const apps = await prisma.serviceApplication.findMany({
      include: { service: { select: { code: true, name: true } } },
      orderBy: { created_at: 'desc' },
      take: 500
    });

    if (format === 'json') {
      return res.json({ type: 'applications', count: apps.length, data: apps });
    }

    const header = ['external_ref', 'service_code', 'service_name', 'status', 'created_at'].join(',');
    const rows = apps.map((a) =>
      [a.external_ref, a.service.code, a.service.name, a.canonical_status, a.created_at.toISOString()]
        .map(escapeCsvCell)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="setu_applications.csv"');
    return res.send([header, ...rows].join('\n'));
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
