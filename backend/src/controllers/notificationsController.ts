import { Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';

export const getNotifications = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const unreadOnly = req.query.unread === 'true';
    const where: any = { user_id: userId };
    if (unreadOnly) where.is_read = false;

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { created_at: 'desc' },
        take: 100
      }),
      prisma.notification.count({ where: { user_id: userId, is_read: false } })
    ]);

    return res.json({ unread_count: unreadCount, notifications });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const markAsRead = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const existing = await prisma.notification.findFirst({
      where: { notification_id: id, user_id: userId }
    });
    if (!existing) return sendStandardError(res, 404, 'NOT_FOUND', 'Notification not found');

    const updated = await prisma.notification.update({
      where: { notification_id: id },
      data: { is_read: true, read_at: new Date() }
    });

    return res.json({ message: 'Notification marked as read', notification: updated });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const markAllAsRead = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    await prisma.notification.updateMany({
      where: { user_id: userId, is_read: false },
      data: { is_read: true, read_at: new Date() }
    });

    return res.json({ message: 'All notifications marked as read' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getPreferences = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const preferences = await prisma.notificationPreference.upsert({
      where: { user_id: userId },
      update: {},
      create: { user_id: userId }
    });

    return res.json({ preferences });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const updatePreferences = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const preferences = await prisma.notificationPreference.upsert({
      where: { user_id: userId },
      update: req.body,
      create: { user_id: userId, ...req.body }
    });

    return res.json({ message: 'Notification preferences updated', preferences });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
