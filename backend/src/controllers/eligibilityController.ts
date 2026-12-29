import { Request, Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';
import { logAuditEvent } from '../middlewares/auditMiddleware';
import {
  evaluateEligibilityCriteria,
  EligibilityCriteria,
  PRELIMINARY_DISCLAIMER
} from '../services/eligibilityEvaluator';

export const checkEligibility = async (req: AuthRequest, res: Response) => {
  try {
    const { scheme_code, fields = {} } = req.body;

    // Look up latest active versioned rule from PostgreSQL
    const rule = await prisma.eligibilityRule.findFirst({
      where: {
        scheme_code: scheme_code.trim(),
        is_active: true,
        effective_from: { lte: new Date() }
      },
      orderBy: { version: 'desc' }
    });

    if (!rule) {
      return sendStandardError(
        res,
        404,
        'ELIGIBILITY_RULE_NOT_FOUND',
        `No active eligibility rule configured for scheme "${scheme_code}".`
      );
    }

    const evaluation = evaluateEligibilityCriteria(
      (rule.criteria || {}) as EligibilityCriteria,
      fields
    );

    // Save per-user eligibility history when authenticated
    if (req.user?.user_id) {
      await prisma.eligibilityCheckHistory.create({
        data: {
          user_id: req.user.user_id,
          rule_id: rule.rule_id,
          scheme_code: rule.scheme_code,
          rule_version: rule.version,
          inputs: fields,
          is_eligible: evaluation.isEligible,
          reasons: evaluation.reasons,
          missing_fields: evaluation.missingFields
        }
      });
    }

    return res.json({
      isEligible: evaluation.isEligible,
      schemeCode: rule.scheme_code,
      schemeTitle: rule.scheme_title,
      benefit: rule.benefit,
      ruleVersion: rule.version,
      reasons: evaluation.reasons,
      missingFields: evaluation.missingFields,
      matchedCriteria: evaluation.matchedCriteria,
      disclaimer: PRELIMINARY_DISCLAIMER
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const listActiveRules = async (_req: Request, res: Response) => {
  try {
    const rules = await prisma.eligibilityRule.findMany({
      where: { is_active: true },
      orderBy: [{ scheme_code: 'asc' }, { version: 'desc' }]
    });

    // Deduplicate to latest active version per scheme_code
    const latestByScheme = new Map<string, any>();
    for (const r of rules) {
      if (!latestByScheme.has(r.scheme_code)) {
        latestByScheme.set(r.scheme_code, r);
      }
    }

    return res.json({
      rules: Array.from(latestByScheme.values()),
      disclaimer: PRELIMINARY_DISCLAIMER
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getEligibilityHistory = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const history = await prisma.eligibilityCheckHistory.findMany({
      where: { user_id: userId },
      orderBy: { created_at: 'desc' },
      take: 50
    });

    return res.json({ history, disclaimer: PRELIMINARY_DISCLAIMER });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

// Admin Endpoints
export const adminListRules = async (_req: AuthRequest, res: Response) => {
  try {
    const rules = await prisma.eligibilityRule.findMany({
      orderBy: [{ scheme_code: 'asc' }, { version: 'desc' }]
    });
    return res.json({ rules });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const adminCreateRule = async (req: AuthRequest, res: Response) => {
  try {
    const { service_id, scheme_code, scheme_title, benefit, description, criteria, is_active, effective_from } = req.body;

    const latest = await prisma.eligibilityRule.findFirst({
      where: { scheme_code },
      orderBy: { version: 'desc' }
    });
    const nextVersion = latest ? latest.version + 1 : 1;

    const rule = await prisma.$transaction(async (tx) => {
      if (is_active) {
        await tx.eligibilityRule.updateMany({
          where: { scheme_code, is_active: true },
          data: { is_active: false }
        });
      }

      return tx.eligibilityRule.create({
        data: {
          service_id: service_id || null,
          scheme_code,
          scheme_title,
          version: nextVersion,
          is_active: is_active ?? true,
          benefit,
          description: description || null,
          criteria,
          effective_from: effective_from ? new Date(effective_from) : new Date()
        }
      });
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-rule-create';
    await logAuditEvent(`admin:${req.user?.user_id}`, 'ELIGIBILITY_RULE_CREATED', `rule:${rule.rule_id}`, traceId, {
      scheme_code: rule.scheme_code,
      version: rule.version
    });

    return res.status(201).json({ message: 'Eligibility rule version created', rule });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const adminToggleRuleActive = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { is_active } = req.body;

    const rule = await prisma.eligibilityRule.findUnique({ where: { rule_id: id } });
    if (!rule) return sendStandardError(res, 404, 'NOT_FOUND', 'Eligibility rule not found');

    const updated = await prisma.eligibilityRule.update({
      where: { rule_id: id },
      data: { is_active: Boolean(is_active) }
    });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-rule-toggle';
    await logAuditEvent(`admin:${req.user?.user_id}`, 'ELIGIBILITY_RULE_TOGGLED', `rule:${id}`, traceId, {
      is_active: updated.is_active
    });

    return res.json({ message: 'Eligibility rule updated', rule: updated });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
