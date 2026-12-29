import { z } from 'zod';

export const documentReviewSchema = z.object({
  status: z.enum(['VERIFIED', 'REJECTED', 'PENDING']),
  remarks: z.string().trim().max(500).optional()
});

export const digiLockerConnectSchema = z.object({
  consent_granted: z.literal(true, {
    errorMap: () => ({ message: 'Explicit citizen consent is required to connect DigiLocker.' })
  }),
  scopes: z.array(z.string().trim()).min(1).optional().default(['documents.read', 'issuer.read'])
});

export const grantConsentSchema = z.object({
  recipient_service_id: z.string().min(1, 'Recipient service ID is required'),
  purpose: z.string().trim().min(5, 'Purpose must be clearly stated').max(500),
  requested_fields: z.union([z.array(z.string().trim()).min(1), z.string().min(2)]),
  expiry_days: z.number().int().min(1).max(365).optional().default(90)
});

export const renewConsentSchema = z.object({
  expiry_days: z.number().int().min(1).max(365).optional().default(90)
});
