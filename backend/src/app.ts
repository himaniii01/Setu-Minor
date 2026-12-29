import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import dotenv from 'dotenv';

import { env } from './config/env';
import prisma from './utils/prisma';
import router from './routes';
import swaggerDocument from './swagger.json';
import { apiLimiter } from './middlewares/rateLimitMiddleware';
import { errorHandler } from './middlewares/errorHandler';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Trust reverse proxy for rate limiting & secure cookies
app.set('trust proxy', 1);

// Strict Helmet security headers with CSP
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"]
      }
    }
  })
);

// Restrict CORS to explicitly configured origins
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow same-origin / server-to-server / curl requests with no Origin header
      if (!origin) return callback(null, true);
      if (env().allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Global API rate limiter
app.use('/api', apiLimiter);

// Swagger Documentation (relax CSP only for Swagger UI route)
app.use(
  '/api/docs',
  helmet({ contentSecurityPolicy: false }),
  swaggerUi.serve,
  swaggerUi.setup(swaggerDocument)
);

// Root info endpoint
app.get('/', (_req, res) => {
  res.json({
    name: 'SETU Interoperability Gateway API',
    status: 'ACTIVE',
    version: '2.0.0',
    documentation: '/api/docs',
    health: '/health',
    ready: '/ready',
    endpoints: '/api/v1'
  });
});

// Liveness Health Check
app.get('/health', (_req, res) => {
  res.json({
    status: 'HEALTHY',
    system: 'SETU Interoperability Gateway',
    version: '2.0.0',
    timestamp: new Date().toISOString()
  });
});

// Readiness Check (verifies PostgreSQL connectivity)
app.get('/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'READY',
      database: 'CONNECTED',
      timestamp: new Date().toISOString()
    });
  } catch {
    res.status(503).json({
      status: 'UNAVAILABLE',
      database: 'DISCONNECTED',
      timestamp: new Date().toISOString()
    });
  }
});

// API Router (/api/v1)
app.use('/api/v1', router);

// 404 Fallback
app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Resource path '${req.originalUrl}' not found on SETU Gateway`
    }
  });
});

// Centralized secure error handler
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  // Fail fast on missing/weak secrets before listening
  env();
  app.listen(PORT, () => {
    console.log(`🚀 SETU Backend Interoperability Gateway listening on http://localhost:${PORT}`);
    console.log(`📚 OpenAPI / Swagger Documentation available at http://localhost:${PORT}/api/docs`);
  });
}

export default app;
