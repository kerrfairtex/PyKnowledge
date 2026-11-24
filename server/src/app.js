import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { errorHandler } from './middleware/error.js';
import healthRouter from './routes/health.js';
import contentRouter from './routes/content.js';
import authRouter from './routes/auth.js';

export function createApp() {
  const app = express();

  // Render (and most hosts) sit behind one proxy; needed for real client IPs
  // in the rate limiter.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());

  app.use(cors({
    origin: config.corsOrigin,
    credentials: true
  }));
  app.use(express.json({ limit: '2mb' }));

  app.use('/api/health', healthRouter);
  app.use('/api/content', contentRouter);
  // Slow down password guessing and sign-up spam.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.authRateLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in 15 minutes.' }
  });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth', authRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(errorHandler);

  return app;
}
