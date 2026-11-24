import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
dotenv.config({ path: join(root, '..', '.env') });
dotenv.config({ path: join(root, '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';

// Never sign logins with a guessable key in production.
if (nodeEnv === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set when NODE_ENV=production');
}

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // Comma-separated list, e.g. "https://pyknowledge.onrender.com,https://www.example.com"
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:8080')
    .split(',').map((o) => o.trim()).filter(Boolean),
  // Sign-in/sign-up attempts allowed per IP per 15 minutes.
  authRateLimit: parseInt(process.env.AUTH_RATE_LIMIT || '20', 10),
  defaultInstitution: process.env.DEFAULT_INSTITUTION_NAME || 'TRAC'
};
