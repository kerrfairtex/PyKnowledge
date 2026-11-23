// Prisma 7 config: CLI settings live here, not in schema.prisma.
// DATABASE_URL is read directly (not via env()) so `prisma generate` also works
// at build time when no database is configured; migrate/seed need it set.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node prisma/seed.js'
  },
  datasource: {
    url: process.env.DATABASE_URL || process.env.DIRECT_URL
  }
});
