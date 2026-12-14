import express from 'express';
import compression from 'compression';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { connectDB } from './db/connect.js';
import { ensureSeeded } from './db/seed.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/authRoutes.js';
import { businessRouter } from './routes/businessRoutes.js';
import { categoryRouter } from './routes/categoryRoutes.js';
import { expenseRouter } from './routes/expenseRoutes.js';
import { invoiceRouter } from './routes/invoiceRoutes.js';
import { itemRouter } from './routes/itemRoutes.js';
import { partyRouter } from './routes/partyRoutes.js';
import { paymentRouter } from './routes/paymentRoutes.js';
import { reportRouter } from './routes/reportRoutes.js';
import { uploadRouter } from './routes/uploadRoutes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(compression({ threshold: 1024 }));
  const allowedOrigins = env.corsOrigin.split(',').map((s) => s.trim());
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return cb(null, true);
        }
        if (env.nodeEnv === 'development' && /^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) {
          return cb(null, true);
        }
        return cb(new Error('CORS origin denied'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'MyBill API', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/business-profile', businessRouter);
  app.use('/api/categories', categoryRouter);
  app.use('/api/items', itemRouter);
  app.use('/api/parties', partyRouter);
  app.use('/api/invoices', invoiceRouter);
  app.use('/api/expenses', expenseRouter);
  app.use('/api/payments', paymentRouter);
  app.use('/api/reports', reportRouter);
  app.use('/api/uploads', uploadRouter);

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const webDistDir = path.resolve(__dirname, '../../web/dist');
  const webIndexFile = path.join(webDistDir, 'index.html');

  if (env.nodeEnv === 'production' && fs.existsSync(webIndexFile)) {
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found' });
    });
    app.use(
      '/assets',
      express.static(path.join(webDistDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(webDistDir));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(webIndexFile);
    });
  }

  app.use(errorHandler);
  return app;
}

if (process.argv[1]?.endsWith('index.ts') || process.argv[1]?.endsWith('index.js')) {
  connectDB()
    .then(() => ensureSeeded())
    .then(() => {
      const app = createApp();
      app.listen(env.port, () => {
        console.log(`[API] MyBill server listening on http://127.0.0.1:${env.port}`);
      });
    })
    .catch((err) => {
      console.error('[Startup Failed]', err);
      process.exit(1);
    });
}
