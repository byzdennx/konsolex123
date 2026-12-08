import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { serverConfig } from './src/server/config.ts';
import { closeDb } from './src/server/db/index.ts';
import { runMigrations } from './src/server/db/migrate.ts';
import { runSeeders } from './src/server/db/seed.ts';
import analyticsRoutes from './src/server/routes/analytics.ts';
import authRoutes from './src/server/routes/auth.ts';
import examRoutes from './src/server/routes/exams.ts';
import scheduleRoutes from './src/server/routes/schedule.ts';
import sessionRoutes from './src/server/routes/session.ts';
import userRoutes from './src/server/routes/users.ts';

async function startServer() {
  // 1. Run SQLite migrations and idempotent seeder
  runMigrations();
  runSeeders();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // 2. Security headers & Content Security Policy (XSS & Clickjacking defense)
  app.use(
    helmet({
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: serverConfig.isProduction
            ? ["'self'"]
            : ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'ws:', 'wss:', 'https://formsubmit.io', 'https://*.formsubmit.io'],
          formAction: ["'self'", 'https://formsubmit.io'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: [
            "'self'",
            'https://*.google.com',
            'https://*.googleusercontent.com',
            'https://*.run.app',
          ],
        },
      },
    })
  );

  // 3. Strict CORS handling (never wildcard on authenticated routes)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
    let allowed = false;

    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        if (host && parsedOrigin.host === host) {
          allowed = true;
        } else if (serverConfig.corsAllowedOrigins.includes(origin)) {
          allowed = true;
        }
      } catch {
        allowed = false;
      }
    }

    if (allowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type,Authorization,X-Requested-With'
      );
      res.setHeader('Vary', 'Origin');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  // 4. Mount REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api', examRoutes);
  app.use('/api', sessionRoutes);
  app.use('/api', scheduleRoutes);
  app.use('/api', analyticsRoutes);

  // Return JSON 404 for unknown /api/* endpoints
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // 5. Vite Dev Middleware OR Static Production Dist
  if (!serverConfig.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  // Global error handler (no stack trace leaks in responses)
  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('[MyExam Server Error]', err);
      res.status(500).json({ error: 'Terjadi kesalahan internal pada server.' });
    }
  );

  const server = app.listen(serverConfig.port, '0.0.0.0', () => {
    console.log(
      `[MyExam] Server running on http://0.0.0.0:${serverConfig.port} (${serverConfig.nodeEnv})`
    );
    if (!serverConfig.hasConfiguredJwtSecret) {
      console.warn(
        '[MyExam] WARNING: JWT_SECRET not set in .env; using ephemeral random in-memory secret.'
      );
    }
  });

  const shutdown = () => {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[MyExam] Fatal startup error:', err);
  process.exit(1);
});
