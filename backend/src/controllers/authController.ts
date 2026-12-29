import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import prisma from '../utils/prisma';
import { env } from '../config/env';
import { sendStandardError } from '../utils/helpers';
import { logAuditEvent } from '../middlewares/auditMiddleware';
import { AuthRequest } from '../middlewares/authMiddleware';
import {
  generateOpaqueToken,
  generateOtpCode,
  hashToken,
  maskEmail,
  maskMobile
} from '../utils/crypto';

const REFRESH_COOKIE_NAME = 'setu_refresh_token';

const getCookieOptions = (expiresAt: Date) => ({
  httpOnly: true,
  secure: env().cookieSecure,
  sameSite: (env().isProd ? 'strict' : 'lax') as 'strict' | 'lax',
  expires: expiresAt,
  path: '/api/v1/auth'
});

const sanitizeUser = (user: any) => ({
  user_id: user.user_id,
  email: user.email,
  mobile_number: user.mobile_number,
  role: user.role,
  is_active: user.is_active,
  is_email_verified: user.is_email_verified,
  is_mobile_verified: user.is_mobile_verified,
  last_login_at: user.last_login_at,
  created_at: user.created_at,
  profile: user.profile || null
});

const signAccessToken = (user: { user_id: string; email: string; role: string }, sessionId: string) => {
  return jwt.sign(
    {
      user_id: user.user_id,
      email: user.email,
      role: user.role,
      session_id: sessionId,
      token_type: 'access'
    },
    env().jwtAccessSecret,
    { expiresIn: env().jwtAccessExpiresIn as any }
  );
};

const createSessionAndTokens = async (
  user: { user_id: string; email: string; role: string },
  req: Request,
  existingFamilyId?: string
) => {
  const rawRefresh = generateOpaqueToken(48);
  const refreshHash = hashToken(rawRefresh);
  const expiresAt = new Date(Date.now() + env().jwtRefreshExpiresInDays * 24 * 60 * 60 * 1000);
  const familyId = existingFamilyId || uuidv4();

  const session = await prisma.userSession.create({
    data: {
      user_id: user.user_id,
      refresh_token_hash: refreshHash,
      family_id: familyId,
      user_agent: (req.headers['user-agent'] || '').slice(0, 255) || null,
      ip_address: req.ip || null,
      expires_at: expiresAt
    }
  });

  const accessToken = signAccessToken(user, session.session_id);
  return { session, accessToken, rawRefresh, expiresAt };
};

export const register = async (req: Request, res: Response) => {
  try {
    const { email, mobile_number, password, full_name, dob, gender, state, district } = req.body;
    const cleanEmail = email.trim().toLowerCase();
    const cleanMobile = mobile_number.trim();

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email: cleanEmail }, { mobile_number: cleanMobile }]
      },
      select: { user_id: true }
    });

    if (existingUser) {
      return sendStandardError(res, 409, 'USER_EXISTS', 'An account with this email or mobile number already exists');
    }

    const password_hash = await bcrypt.hash(password, env().bcryptRounds);
    const prototype_cit_id = `SETU-CIT-${uuidv4().replace(/-/g, '').slice(0, 8).toUpperCase()}`;

    const citizenRole = await prisma.role.findUnique({ where: { name: 'CITIZEN' } });

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: cleanEmail,
          mobile_number: cleanMobile,
          password_hash,
          role: 'CITIZEN',
          role_id: citizenRole?.role_id || null,
          profile: {
            create: {
              full_name,
              dob: dob || '1990-01-01',
              gender: gender || 'Not Specified',
              demo_address: '',
              district: district || '',
              state: state || '',
              prototype_cit_id
            }
          },
          notification_preference: {
            create: {}
          },
          activity_logs: {
            create: {
              action: 'ACCOUNT_CREATED',
              entity_type: 'user',
              summary: 'Registered a new citizen account on SETU'
            }
          }
        },
        include: { profile: true }
      });
      return created;
    });

    const { accessToken, rawRefresh, expiresAt } = await createSessionAndTokens(user, req);
    res.cookie(REFRESH_COOKIE_NAME, rawRefresh, getCookieOptions(expiresAt));

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-reg';
    await logAuditEvent(`user:${user.user_id}`, 'USER_REGISTERED', `user:${user.user_id}`, traceId, {
      email_masked: maskEmail(cleanEmail),
      prototype_cit_id
    });

    return res.status(201).json({
      message: 'Citizen account registered successfully',
      token: accessToken,
      access_token: accessToken,
      user: sanitizeUser(user)
    });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return sendStandardError(res, 409, 'USER_EXISTS', 'An account with this email or mobile number already exists');
    }
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { identifier, password } = req.body;
    const cleanId = identifier.trim().toLowerCase();
    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-login';

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ email: cleanId }, { mobile_number: cleanId }],
        deleted_at: null
      },
      include: { profile: true }
    });

    if (!user) {
      await logAuditEvent('anonymous', 'LOGIN_FAILED', 'auth', traceId, { reason: 'USER_NOT_FOUND' });
      return sendStandardError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email/mobile or password');
    }

    if (!user.is_active) {
      return sendStandardError(res, 403, 'ACCOUNT_INACTIVE', 'This account has been deactivated');
    }

    if (user.is_suspended) {
      return sendStandardError(res, 403, 'ACCOUNT_SUSPENDED', 'This account has been suspended. Contact support.');
    }

    if (user.locked_until && user.locked_until > new Date()) {
      return sendStandardError(
        res,
        423,
        'ACCOUNT_LOCKED',
        'Account temporarily locked due to multiple failed login attempts. Please try again later.'
      );
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      const nextAttempts = user.failed_login_attempts + 1;
      const shouldLock = nextAttempts >= env().maxFailedLogins;

      await prisma.user.update({
        where: { user_id: user.user_id },
        data: {
          failed_login_attempts: shouldLock ? 0 : nextAttempts,
          locked_until: shouldLock ? new Date(Date.now() + env().lockoutMinutes * 60 * 1000) : null
        }
      });

      await logAuditEvent(`user:${user.user_id}`, 'LOGIN_FAILED', `user:${user.user_id}`, traceId, {
        reason: 'INVALID_PASSWORD',
        locked: shouldLock
      });

      return sendStandardError(res, 401, 'INVALID_CREDENTIALS', 'Invalid email/mobile or password');
    }

    await prisma.user.update({
      where: { user_id: user.user_id },
      data: {
        failed_login_attempts: 0,
        locked_until: null,
        last_login_at: new Date()
      }
    });

    const { accessToken, rawRefresh, expiresAt } = await createSessionAndTokens(user, req);
    res.cookie(REFRESH_COOKIE_NAME, rawRefresh, getCookieOptions(expiresAt));

    await logAuditEvent(`user:${user.user_id}`, 'USER_LOGIN', `user:${user.user_id}`, traceId, {
      email_masked: maskEmail(user.email)
    });

    return res.json({
      message: 'Login successful',
      token: accessToken,
      access_token: accessToken,
      user: sanitizeUser(user)
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const refresh = async (req: Request, res: Response) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refresh_token;
    if (!rawToken || typeof rawToken !== 'string') {
      return sendStandardError(res, 401, 'REFRESH_REQUIRED', 'Refresh token is required');
    }

    const tokenHash = hashToken(rawToken);
    const existingSession = await prisma.userSession.findUnique({
      where: { refresh_token_hash: tokenHash },
      include: { user: { include: { profile: true } } }
    });

    if (!existingSession) {
      return sendStandardError(res, 401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh token');
    }

    // Reuse detection: if token was already revoked, revoke entire family
    if (existingSession.revoked_at) {
      await prisma.userSession.updateMany({
        where: { family_id: existingSession.family_id },
        data: { revoked_at: new Date() }
      });
      res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
      return sendStandardError(res, 401, 'TOKEN_REUSE_DETECTED', 'Session invalidated due to token reuse. Please login again.');
    }

    if (existingSession.expires_at < new Date()) {
      await prisma.userSession.update({
        where: { session_id: existingSession.session_id },
        data: { revoked_at: new Date() }
      });
      res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
      return sendStandardError(res, 401, 'SESSION_EXPIRED', 'Session has expired. Please login again.');
    }

    const user = existingSession.user;
    if (!user.is_active || user.is_suspended || user.deleted_at) {
      return sendStandardError(res, 403, 'ACCOUNT_INACTIVE', 'Account is inactive or suspended');
    }

    // Rotate refresh token
    await prisma.userSession.update({
      where: { session_id: existingSession.session_id },
      data: { revoked_at: new Date() }
    });

    const { accessToken, rawRefresh, expiresAt } = await createSessionAndTokens(
      user,
      req,
      existingSession.family_id
    );
    res.cookie(REFRESH_COOKIE_NAME, rawRefresh, getCookieOptions(expiresAt));

    return res.json({
      message: 'Token refreshed successfully',
      token: accessToken,
      access_token: accessToken,
      user: sanitizeUser(user)
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const logout = async (req: Request, res: Response) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refresh_token;
    if (rawToken && typeof rawToken === 'string') {
      const tokenHash = hashToken(rawToken);
      await prisma.userSession.updateMany({
        where: { refresh_token_hash: tokenHash, revoked_at: null },
        data: { revoked_at: new Date() }
      });
    }
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    return res.json({ message: 'Logged out successfully' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const logoutAll = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    await prisma.userSession.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: new Date() }
    });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-logout-all';
    await logAuditEvent(`user:${userId}`, 'ALL_SESSIONS_REVOKED', `user:${userId}`, traceId);

    return res.json({ message: 'All active sessions have been invalidated' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getSessions = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const sessions = await prisma.userSession.findMany({
      where: { user_id: userId, revoked_at: null, expires_at: { gt: new Date() } },
      select: {
        session_id: true,
        user_agent: true,
        ip_address: true,
        created_at: true,
        expires_at: true
      },
      orderBy: { created_at: 'desc' }
    });

    return res.json({
      sessions: sessions.map((s) => ({
        ...s,
        is_current: s.session_id === req.user?.session_id
      }))
    });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const getMe = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');
    }

    const user = await prisma.user.findUnique({
      where: { user_id: req.user.user_id },
      include: { profile: true }
    });

    if (!user || user.deleted_at) {
      return sendStandardError(res, 404, 'NOT_FOUND', 'User profile not found');
    }

    return res.json({ user: sanitizeUser(user) });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const cleanEmail = req.body.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      select: { user_id: true, is_active: true, deleted_at: true }
    });

    const responsePayload: any = {
      message: 'If an account exists for this email, a password reset link/token has been issued.'
    };

    if (user && user.is_active && !user.deleted_at) {
      const rawToken = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 minutes

      await prisma.passwordResetToken.create({
        data: {
          user_id: user.user_id,
          token_hash: hashToken(rawToken),
          expires_at: expiresAt
        }
      });

      const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-pwd-forgot';
      await logAuditEvent(`user:${user.user_id}`, 'PASSWORD_RESET_REQUESTED', `user:${user.user_id}`, traceId);

      // Only expose reset token in non-production dev mode when SMTP isn't configured
      if (!env().isProd && !process.env.SMTP_HOST) {
        responsePayload.dev_reset_token = rawToken;
      }
    }

    return res.json(responsePayload);
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const resetPassword = async (req: Request, res: Response) => {
  try {
    const { token, new_password } = req.body;
    const tokenHash = hashToken(token);

    const record = await prisma.passwordResetToken.findUnique({
      where: { token_hash: tokenHash }
    });

    if (!record || record.used_at || record.expires_at < new Date()) {
      return sendStandardError(res, 400, 'INVALID_RESET_TOKEN', 'Password reset token is invalid or expired');
    }

    const password_hash = await bcrypt.hash(new_password, env().bcryptRounds);

    await prisma.$transaction([
      prisma.user.update({
        where: { user_id: record.user_id },
        data: {
          password_hash,
          failed_login_attempts: 0,
          locked_until: null
        }
      }),
      prisma.passwordResetToken.update({
        where: { reset_id: record.reset_id },
        data: { used_at: new Date() }
      }),
      prisma.userSession.updateMany({
        where: { user_id: record.user_id, revoked_at: null },
        data: { revoked_at: new Date() }
      }),
      prisma.notification.create({
        data: {
          user_id: record.user_id,
          type: 'SECURITY',
          title: 'Password Reset Successful',
          message: 'Your account password was reset and all previous sessions were signed out.'
        }
      })
    ]);

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-pwd-reset';
    await logAuditEvent(`user:${record.user_id}`, 'PASSWORD_RESET_COMPLETED', `user:${record.user_id}`, traceId);

    return res.json({ message: 'Password reset successfully. Please login with your new password.' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const changePassword = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const { current_password, new_password } = req.body;
    const user = await prisma.user.findUnique({ where: { user_id: userId } });
    if (!user) return sendStandardError(res, 404, 'NOT_FOUND', 'User not found');

    const isValid = await bcrypt.compare(current_password, user.password_hash);
    if (!isValid) {
      return sendStandardError(res, 400, 'INVALID_PASSWORD', 'Current password is incorrect');
    }

    const password_hash = await bcrypt.hash(new_password, env().bcryptRounds);

    await prisma.$transaction([
      prisma.user.update({
        where: { user_id: userId },
        data: { password_hash }
      }),
      prisma.userSession.updateMany({
        where: {
          user_id: userId,
          revoked_at: null,
          ...(req.user?.session_id ? { session_id: { not: req.user.session_id } } : {})
        },
        data: { revoked_at: new Date() }
      }),
      prisma.notification.create({
        data: {
          user_id: userId,
          type: 'SECURITY',
          title: 'Password Changed',
          message: 'Your account password was changed. Other active sessions were signed out.'
        }
      })
    ]);

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-pwd-chg';
    await logAuditEvent(`user:${userId}`, 'PASSWORD_CHANGED', `user:${userId}`, traceId);

    return res.json({ message: 'Password updated successfully' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const requestEmailVerification = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const user = await prisma.user.findUnique({
      where: { user_id: userId },
      select: { user_id: true, email: true, is_email_verified: true }
    });
    if (!user) return sendStandardError(res, 404, 'NOT_FOUND', 'User not found');
    if (user.is_email_verified) return res.json({ message: 'Email is already verified' });

    const code = generateOtpCode(6);
    await prisma.verificationToken.create({
      data: {
        user_id: userId,
        type: 'EMAIL_VERIFICATION',
        target: user.email,
        token_hash: hashToken(code),
        expires_at: new Date(Date.now() + 15 * 60 * 1000)
      }
    });

    const payload: any = {
      message: `Verification code sent to ${maskEmail(user.email)}`
    };
    if (!env().isProd && !process.env.SMTP_HOST) {
      payload.dev_verification_code = code;
    }
    return res.json(payload);
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const confirmEmailVerification = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const tokenHash = hashToken(req.body.code);
    const record = await prisma.verificationToken.findFirst({
      where: {
        user_id: userId,
        type: 'EMAIL_VERIFICATION',
        token_hash: tokenHash,
        verified_at: null,
        expires_at: { gt: new Date() }
      }
    });

    if (!record) {
      return sendStandardError(res, 400, 'INVALID_CODE', 'Invalid or expired verification code');
    }

    await prisma.$transaction([
      prisma.verificationToken.update({
        where: { verification_id: record.verification_id },
        data: { verified_at: new Date() }
      }),
      prisma.user.update({
        where: { user_id: userId },
        data: { is_email_verified: true }
      })
    ]);

    return res.json({ message: 'Email verified successfully' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const requestMobileVerification = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const user = await prisma.user.findUnique({
      where: { user_id: userId },
      select: { user_id: true, mobile_number: true, is_mobile_verified: true }
    });
    if (!user) return sendStandardError(res, 404, 'NOT_FOUND', 'User not found');
    if (user.is_mobile_verified) return res.json({ message: 'Mobile number is already verified' });

    const code = generateOtpCode(6);
    await prisma.verificationToken.create({
      data: {
        user_id: userId,
        type: 'MOBILE_VERIFICATION',
        target: user.mobile_number,
        token_hash: hashToken(code),
        expires_at: new Date(Date.now() + 10 * 60 * 1000)
      }
    });

    const payload: any = {
      message: `Verification OTP sent to ${maskMobile(user.mobile_number)}`
    };
    if (!env().isProd) {
      payload.dev_verification_code = code;
    }
    return res.json(payload);
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const confirmMobileVerification = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const tokenHash = hashToken(req.body.code);
    const record = await prisma.verificationToken.findFirst({
      where: {
        user_id: userId,
        type: 'MOBILE_VERIFICATION',
        token_hash: tokenHash,
        verified_at: null,
        expires_at: { gt: new Date() }
      }
    });

    if (!record) {
      return sendStandardError(res, 400, 'INVALID_CODE', 'Invalid or expired OTP');
    }

    await prisma.$transaction([
      prisma.verificationToken.update({
        where: { verification_id: record.verification_id },
        data: { verified_at: new Date() }
      }),
      prisma.user.update({
        where: { user_id: userId },
        data: { is_mobile_verified: true }
      })
    ]);

    return res.json({ message: 'Mobile number verified successfully' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};

export const deactivateAccount = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return sendStandardError(res, 401, 'UNAUTHORIZED', 'Not authenticated');

    const user = await prisma.user.findUnique({ where: { user_id: userId } });
    if (!user) return sendStandardError(res, 404, 'NOT_FOUND', 'User not found');

    const isValid = await bcrypt.compare(req.body.password, user.password_hash);
    if (!isValid) {
      return sendStandardError(res, 400, 'INVALID_PASSWORD', 'Password confirmation failed');
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { user_id: userId },
        data: { is_active: false, deleted_at: new Date() }
      }),
      prisma.userSession.updateMany({
        where: { user_id: userId, revoked_at: null },
        data: { revoked_at: new Date() }
      })
    ]);

    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });

    const traceId = (res.getHeader('X-Trace-Id') as string) || 'tr-acct-del';
    await logAuditEvent(`user:${userId}`, 'ACCOUNT_DEACTIVATED', `user:${userId}`, traceId);

    return res.json({ message: 'Account deactivated and all sessions revoked' });
  } catch (err: any) {
    return sendStandardError(res, 500, 'SERVER_ERROR', err.message);
  }
};
