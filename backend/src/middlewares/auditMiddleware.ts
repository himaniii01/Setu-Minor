import prisma from '../utils/prisma';

const SENSITIVE_KEY_PATTERN = /(password|token|secret|otp|authorization|cookie|aadhaar|pan|bank|ssn)/i;

const redactObject = (input: Record<string, any>): Record<string, any> => {
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      result[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = redactObject(value);
    } else {
      result[key] = value;
    }
  }
  return result;
};

export const logAuditEvent = async (
  actor: string,
  action: string,
  resource: string,
  traceId: string,
  metadata: Record<string, any> = {}
) => {
  try {
    const redactedMeta = redactObject(metadata);
    await prisma.auditLog.create({
      data: {
        actor,
        action,
        resource,
        trace_id: traceId,
        redacted_metadata: JSON.stringify(redactedMeta)
      }
    });
  } catch (err) {
    console.error('⚠️ Failed to write audit log:', err);
  }
};
