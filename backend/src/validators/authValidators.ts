import { z } from 'zod';

const strongPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must be at most 128 characters long')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(255),
  mobile_number: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, 'Valid 10-digit Indian mobile number is required'),
  password: strongPassword,
  full_name: z.string().trim().min(2, 'Full name is required').max(120),
  dob: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be YYYY-MM-DD')
    .optional(),
  gender: z.string().trim().max(32).optional(),
  state: z.string().trim().max(80).optional(),
  district: z.string().trim().max(80).optional()
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email or mobile number is required').max(255),
  password: z.string().min(1, 'Password is required').max(128)
});

export const refreshSchema = z.object({
  refresh_token: z.string().min(10).optional()
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email address is required')
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Reset token is required'),
  new_password: strongPassword
});

export const verifyConfirmSchema = z.object({
  code: z.string().trim().min(4, 'Verification code is required').max(128)
});

export const changePasswordSchema = z.object({
  current_password: z.string().min(1, 'Current password is required'),
  new_password: strongPassword
});

export const deactivateAccountSchema = z.object({
  password: z.string().min(1, 'Password confirmation is required')
});
