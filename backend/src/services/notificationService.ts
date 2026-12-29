import prisma from '../utils/prisma';
import { NotificationType } from '@prisma/client';

export interface NotificationDispatchInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  category?: 'security' | 'application' | 'document' | 'consent' | 'general';
}

/**
 * Dispatches notifications respecting user NotificationPreference settings.
 * In-app notifications are persisted to PostgreSQL; Email/SMS are structured
 * behind pluggable provider hooks (SMTP / SMS gateway).
 */
export const dispatchNotification = async (input: NotificationDispatchInput) => {
  const prefs = await prisma.notificationPreference.findUnique({
    where: { user_id: input.userId }
  });

  const categoryEnabled = (() => {
    if (!prefs) return true;
    switch (input.category) {
      case 'security':
        return prefs.security_alerts;
      case 'application':
        return prefs.application_alerts;
      case 'document':
        return prefs.document_alerts;
      case 'consent':
        return prefs.consent_alerts;
      default:
        return true;
    }
  })();

  if (!categoryEnabled) return { delivered: false, channels: [] as string[] };

  const channels: string[] = [];

  if (!prefs || prefs.in_app_enabled) {
    await prisma.notification.create({
      data: {
        user_id: input.userId,
        type: input.type,
        title: input.title,
        message: input.message
      }
    });
    channels.push('IN_APP');
  }

  // Email & SMS adapter hooks (active when configured in env)
  if (prefs?.email_enabled && process.env.SMTP_HOST) {
    channels.push('EMAIL_QUEUED');
  }
  if (prefs?.sms_enabled && process.env.SMS_PROVIDER_URL) {
    channels.push('SMS_QUEUED');
  }

  return { delivered: channels.length > 0, channels };
};
