import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import incidentRoutes from './routes/incidents.js';
import adminRoutes from './routes/admin.js';
import surveyRoutes from './routes/survey.js';
import publicRoutes from './routes/public.js';
import fieldLogRoutes from './routes/fieldlog.js';
import { apiNotFound, errorHandler, fallbackNotFound, requestId } from './middleware/errorHandler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CLIENT_DIST = path.resolve(__dirname, '..', '..', 'client', 'dist');

export function createApp({ clientDist = DEFAULT_CLIENT_DIST, logRequests = process.env.NODE_ENV !== 'test' } = {}) {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(requestId);

  if (logRequests) {
    app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => {
        if (req.path === '/api/health') return;
        console.log(`[${req.id}] ${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${Date.now() - start}ms`);
      });
      next();
    });
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'img-src': [
            "'self'",
            'data:',
            'blob:',
            'https://server.arcgisonline.com',
            'https://*.tile.openstreetmap.org',
          ],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          'connect-src': [
            "'self'",
            'https://fcmregistrations.googleapis.com',
            'https://firebaseinstallations.googleapis.com',
            'https://firebase.googleapis.com',
          ],
          'worker-src': ["'self'"],
          'manifest-src': ["'self'"],
        },
      },
    })
  );
  app.use(cors({ origin: config.clientOrigin }));
  app.use(express.json({ limit: '100kb' }));

  app.use('/uploads', express.static(config.uploadDir, { maxAge: '7d', fallthrough: true }));

  app.get('/api/health', (_req, res) => {
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({ ok: dbUp, db: dbUp ? 'connected' : 'unavailable', uptimeSeconds: Math.round(process.uptime()) });
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/incidents', incidentRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/survey', surveyRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/field-log', fieldLogRoutes);
  app.use('/api', apiNotFound);

  // Optional single-server deployment: serve the built React app and let the
  // browser router handle client-side paths (it renders its own 404 page).
  const indexHtml = path.join(clientDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(
      express.static(clientDist, {
        index: false,
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(`${path.sep}sw.js`) || filePath.endsWith(`${path.sep}manifest.webmanifest`)) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/uploads/') || req.path.includes('.') || req.accepts(['html', 'json']) !== 'html') return next();
      res.sendFile(indexHtml);
    });
  }

  app.use(fallbackNotFound);
  app.use(errorHandler);
  return app;
}
