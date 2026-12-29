import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';

export const getCitizenDashboardSummary = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const [profile, applications, documents, notifications, activity, eligibilityChecks, recommendations] =
      await Promise.all([
        prisma.citizenProfile.findUnique({ where: { user_id: userId } }),
        prisma.serviceApplication.findMany({
          where: { user_id: userId },
          include: { service: { select: { name: true, code: true, category: true } } },
          orderBy: { updated_at: 'desc' }
        }),
        prisma.document.findMany({
          where: { user_id: userId, deleted_at: null },
          select: { verification_status: true, expiry: true }
        }),
        prisma.notification.findMany({
          where: { user_id: userId },
          orderBy: { created_at: 'desc' },
          take: 5
        }),
        prisma.activityLog.findMany({
          where: { user_id: userId },
          orderBy: { created_at: 'desc' },
          take: 10
        }),
        prisma.eligibilityCheckHistory.findMany({
          where: { user_id: userId },
          orderBy: { created_at: 'desc' },
          take: 5
        }),
        prisma.governmentService.findMany({
          where: { availability_status: 'AVAILABLE' },
          take: 4,
          select: {
            service_id: true,
            code: true,
            name: true,
            category: true,
            provider: true,
            integration_type: true
          }
        })
      ]);

    // Profile completion calculation
    const completionFields = [
      profile?.full_name,
      profile?.dob,
      profile?.gender,
      profile?.demo_address,
      profile?.district,
      profile?.state,
      profile?.annual_income,
      profile?.category
    ];
    const filled = completionFields.filter((v) => v !== undefined && v !== null && String(v).trim() !== '').length;
    const profileCompletion = Math.round((filled / completionFields.length) * 100);

    const statusCounts = applications.reduce(
      (acc, app) => {
        acc.total += 1;
        if (['SUBMITTED', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'FAILED_SYNC'].includes(app.canonical_status)) {
          acc.pending += 1;
        } else if (['APPROVED', 'COMPLETED'].includes(app.canonical_status)) {
          acc.approved += 1;
        } else if (app.canonical_status === 'REJECTED') {
          acc.rejected += 1;
        } else if (app.canonical_status === 'DRAFT') {
          acc.draft += 1;
        }
        return acc;
      },
      { total: 0, pending: 0, approved: 0, rejected: 0, draft: 0 }
    );

    const docSummary = documents.reduce(
      (acc, d) => {
        acc.total += 1;
        if (d.verification_status === 'VERIFIED') acc.verified += 1;
        else if (d.verification_status === 'PENDING') acc.pending += 1;
        else if (d.verification_status === 'REJECTED') acc.rejected += 1;
        return acc;
      },
      { total: 0, verified: 0, pending: 0, rejected: 0 }
    );

    return res.json({
      profile,
      profile_completion_pct: profileCompletion,
      application_counts: statusCounts,
      recent_applications: applications.slice(0, 5),
      document_summary: docSummary,
      recent_notifications: notifications,
      recent_activity: activity,
      eligibility_summary: eligibilityChecks,
      recommended_schemes: recommendations
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
