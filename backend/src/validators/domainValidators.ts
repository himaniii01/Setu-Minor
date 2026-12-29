import { z } from 'zod';

export const eligibilityCheckSchema = z.object({
  scheme_code: z.string().trim().min(1, 'Scheme code is required').max(64),
  fields: z.record(z.any()).optional().default({})
});

export const eligibilityCriteriaSchema = z.object({
  min_age: z.number().min(0).max(150).optional(),
  max_age: z.number().min(0).max(150).optional(),
  min_income: z.number().min(0).optional(),
  max_income: z.number().min(0).optional(),
  allowed_genders: z.array(z.string().trim()).optional(),
  allowed_states: z.array(z.string().trim()).optional(),
  allowed_categories: z.array(z.string().trim()).optional(),
  allowed_employment_statuses: z.array(z.string().trim()).optional(),
  allowed_education_levels: z.array(z.string().trim()).optional(),
  min_attendance: z.number().min(0).max(100).optional(),
  min_marks_percentage: z.number().min(0).max(100).optional(),
  min_land_size: z.number().min(0).optional(),
  disallowed_taxpayer: z.boolean().optional(),
  disallowed_house_owner: z.boolean().optional(),
  required_ration_types: z.array(z.string().trim()).optional(),
  required_fitness: z.boolean().optional()
});

export const createEligibilityRuleSchema = z.object({
  service_id: z.string().uuid().optional().nullable(),
  scheme_code: z.string().trim().min(2).max(64),
  scheme_title: z.string().trim().min(3).max(160),
  benefit: z.string().trim().min(3).max(300),
  description: z.string().trim().max(1000).optional(),
  criteria: eligibilityCriteriaSchema,
  is_active: z.boolean().optional().default(true),
  effective_from: z.string().datetime().optional()
});

export const saveDraftSchema = z.object({
  application_id: z.string().uuid().optional(),
  service_id: z.string().min(1, 'Service ID is required'),
  form_data: z.record(z.any()).optional().default({})
});

export const submitApplicationSchema = z.object({
  application_id: z.string().uuid().optional(),
  service_id: z.string().min(1, 'Service ID is required'),
  consent_id: z.string().uuid().optional().nullable(),
  idempotency_key: z.string().trim().min(6, 'Idempotency key is required').max(128),
  form_data: z.record(z.any()).optional().default({})
});

export const cancelApplicationSchema = z.object({
  reason: z.string().trim().max(500).optional()
});

export const adminReviewApplicationSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'ACTION_REQUIRED', 'APPROVED', 'REJECTED', 'COMPLETED']),
  message: z.string().trim().min(3, 'Review message is required').max(1000),
  rejection_reason: z.string().trim().max(1000).optional()
});
