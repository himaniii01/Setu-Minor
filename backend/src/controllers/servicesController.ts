import { Request, Response } from 'express';
import prisma from '../utils/prisma';
import { AuthRequest } from '../middlewares/authMiddleware';
import { sendStandardError } from '../utils/helpers';
import { fetchPublicOpenDataCatalog } from '../connectors';

export const getAllServices = async (req: Request, res: Response) => {
  try {
    const { category, state, department, availability_status, integration_type, search } = req.query;

    const where: any = {};
    if (category) where.category = { equals: category as string, mode: 'insensitive' };
    if (state) where.state = { equals: state as string, mode: 'insensitive' };
    if (department) where.department = { contains: department as string, mode: 'insensitive' };
    if (availability_status) where.availability_status = availability_status as string;
    if (integration_type) where.integration_type = integration_type as string;
    if (search) {
      const q = (search as string).trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { code: { contains: q, mode: 'insensitive' } },
        { provider: { contains: q, mode: 'insensitive' } },
        { department: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } }
      ];
    }

    const services = await prisma.governmentService.findMany({
      where,
      include: {
        api_registry: {
          select: {
            api_registry_id: true,
            service_name: true,
            health: true,
            protocol: true,
            environment: true,
            api_version: true,
            simulate_failure: true
          }
        }
      },
      orderBy: { created_at: 'asc' }
    });

    return res.json({
      count: services.length,
      services
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getServiceById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const service = await prisma.governmentService.findUnique({
      where: { service_id: id },
      include: {
        api_registry: true,
        eligibility_rules: {
          where: { is_active: true },
          orderBy: { version: 'desc' },
          take: 1
        }
      }
    });

    if (!service) {
      return sendStandardError(res, 404, 'NOT_FOUND', 'Service not found');
    }

    const related = await prisma.governmentService.findMany({
      where: {
        service_id: { not: service.service_id },
        OR: [{ category: service.category }, { department: service.department }]
      },
      take: 4,
      select: {
        service_id: true,
        code: true,
        name: true,
        provider: true,
        category: true,
        integration_type: true,
        availability_status: true
      }
    });

    return res.json({ service, related_services: related });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getServiceRecommendations = async (req: AuthRequest, res: Response) => {
  try {
    const where: any = { availability_status: 'AVAILABLE' };

    if (req.user?.user_id) {
      const profile = await prisma.citizenProfile.findUnique({
        where: { user_id: req.user.user_id },
        select: { state: true }
      });
      if (profile?.state) {
        where.OR = [
          { state: { contains: profile.state, mode: 'insensitive' } },
          { state: { contains: 'Central', mode: 'insensitive' } }
        ];
      }
    }

    const services = await prisma.governmentService.findMany({
      where,
      take: 6,
      include: {
        api_registry: {
          select: {
            api_registry_id: true,
            service_name: true,
            health: true,
            environment: true
          }
        }
      }
    });

    return res.json({ recommendations: services });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getBookmarks = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const bookmarks = await prisma.serviceBookmark.findMany({
      where: { user_id: userId },
      include: {
        service: {
          include: {
            api_registry: {
              select: { health: true, environment: true, protocol: true }
            }
          }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    return res.json({ bookmarks });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const addBookmark = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const service = await prisma.governmentService.findUnique({ where: { service_id: id } });
    if (!service) return sendStandardError(res, 404, 'NOT_FOUND', 'Service not found');

    const bookmark = await prisma.serviceBookmark.upsert({
      where: { user_id_service_id: { user_id: userId, service_id: id } },
      update: {},
      create: { user_id: userId, service_id: id },
      include: { service: true }
    });

    return res.status(201).json({ message: 'Service bookmarked', bookmark });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const removeBookmark = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    const { id } = req.params;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    await prisma.serviceBookmark.deleteMany({
      where: { user_id: userId, service_id: id }
    });

    return res.json({ message: 'Bookmark removed' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getPublicDatasets = async (_req: Request, res: Response) => {
  try {
    const data = await fetchPublicOpenDataCatalog();
    return res.json(data);
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
