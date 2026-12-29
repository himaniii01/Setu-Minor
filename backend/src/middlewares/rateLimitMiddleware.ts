import rateLimit from 'express-rate-limit';

const makeLimiter = (windowMs: number, max: number, message: string) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
    message: {
      error: {
        code: 'TOO_MANY_REQUESTS',
        message
      }
    }
  });

export const apiLimiter = makeLimiter(
  15 * 60 * 1000,
  200,
  'API rate limit exceeded. Please try again later.'
);

export const authLimiter = makeLimiter(
  15 * 60 * 1000,
  15,
  'Too many authentication attempts. Please try again in 15 minutes.'
);

export const otpLimiter = makeLimiter(
  15 * 60 * 1000,
  8,
  'Too many verification or password reset requests. Please try again later.'
);
