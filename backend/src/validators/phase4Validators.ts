import { z } from 'zod';

export const updateNotificationPrefsSchema = z.object({
  in_app_enabled: z.boolean().optional(),
  email_enabled: z.boolean().optional(),
  sms_enabled: z.boolean().optional(),
  security_alerts: z.boolean().optional(),
  application_alerts: z.boolean().optional(),
  document_alerts: z.boolean().optional(),
  consent_alerts: z.boolean().optional()
});

export const toggleSuspendUserSchema = z.object({
  is_suspended: z.boolean()
});

export const createServiceSchema = z.object({
  code: z.string().trim().min(2).max(64),
  name: z.string().trim().min(3).max(200),
  provider: z.string().trim().min(2).max(160),
  department: z.string().trim().min(2).max(160).optional().default('General Administration'),
  category: z.string().trim().min(2).max(120),
  integration_type: z
    .enum(['MOCK_SIMULATION', 'PUBLIC_OPEN_DATA', 'OFFICIAL_SANDBOX', 'PARTNER_ONLY', 'REDIRECT_ONLY'])
    .optional()
    .default('MOCK_SIMULATION'),
  state: z.string().trim().max(100).optional().default('Central/State Neutral'),
  required_documents: z.string().trim().min(2).max(500),
  description: z.string().trim().min(5).max(2000),
  fee_info: z.string().trim().max(300).optional(),
  procedure: z.string().trim().max(2000).optional(),
  processing_time: z.string().trim().max(120).optional(),
  official_url: z.string().url().optional().or(z.literal('')),
  availability_status: z.enum(['AVAILABLE', 'MAINTENANCE', 'UNAVAILABLE']).optional().default('AVAILABLE'),
  api_registry_id: z.string().uuid().optional().nullable()
});

export const updateServiceSchema = createServiceSchema.partial();
