import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import prisma from '../utils/prisma';
import { sendStandardError } from '../utils/helpers';

export interface AuthUser {
  user_id: string;
  email: string;
  role: string;
  session_id?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export interface AccessTokenPayload {
  user_id: string;
  email: string;
  role: string;
  session_id?: string;
  token_type: 'access';
}

export const authenticateToken = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return sendStandardError(res, 401, 'UNAUTHORIZED', 'Authentication token required');
  }

  let decoded: AccessTokenPayload;
  try {
    decoded = jwt.verify(token, env().jwtAccessSecret) as AccessTokenPayload;
  } catch {
    return sendStandardError(res, 401, 'INVALID_TOKEN', 'Invalid or expired access token');
  }

  if (decoded.token_type !== 'access' || !decoded.user_id) {
    return sendStandardError(res, 401, 'INVALID_TOKEN', 'Invalid token type');
  }

  // Verify account is still active and not suspended/deleted
  try {
    const user = await prisma.user.findUnique({
      where: { user_id: decoded.user_id },
      select: {
        user_id: true,
        email: true,
        role: true,
        is_active: true,
        is_suspended: true,
        deleted_at: true
      }
    });

    if (!user || !user.is_active || user.deleted_at) {
      return sendStandardError(res, 401, 'ACCOUNT_INACTIVE', 'Account is no longer active');
    }

    if (user.is_suspended) {
      return sendStandardError(res, 403, 'ACCOUNT_SUSPENDED', 'Account has been suspended by an administrator');
    }

    req.user = {
      user_id: user.user_id,
      email: user.email,
      role: user.role,
      session_id: decoded.session_id
    };

    next();
  } catch {
    return sendStandardError(res, 500, 'SERVER_ERROR', 'Unable to verify authentication state');
  }
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) return next();

  try {
    const decoded = jwt.verify(token, env().jwtAccessSecret) as AccessTokenPayload;
    if (decoded.token_type === 'access' && decoded.user_id) {
      req.user = {
        user_id: decoded.user_id,
        email: decoded.email,
        role: decoded.role,
        session_id: decoded.session_id
      };
    }
  } catch {
    // Ignore invalid optional token
  }
  next();
};

export const requireRole = (roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return sendStandardError(
        res,
        403,
        'FORBIDDEN',
        `Access restricted to roles: ${roles.join(', ')}`
      );
    }
    next();
  };
};

export const requirePermission = (permissionCode: string) => {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return sendStandardError(res, 401, 'UNAUTHORIZED', 'Authentication required');
    }
    // ADMIN always has full access
    if (req.user.role === 'ADMIN') return next();

    try {
      const role = await prisma.role.findUnique({
        where: { name: req.user.role as any },
        include: {
          permissions: {
            include: { permission: true }
          }
        }
      });

      const hasPerm = role?.permissions.some((rp) => rp.permission.code === permissionCode);
      if (!hasPerm) {
        return sendStandardError(res, 403, 'FORBIDDEN', `Missing required permission: ${permissionCode}`);
      }
      next();
    } catch {
      return sendStandardError(res, 500, 'SERVER_ERROR', 'Unable to verify permissions');
    }
  };
};
