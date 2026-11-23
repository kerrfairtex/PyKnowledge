import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const globalForPrisma = globalThis;

// Prisma 7: the client connects through a driver adapter (the schema no longer
// holds the URL). The pool connects lazily, so importing this without a
// database (tests, `node -e` checks) does not fail.
export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL })
});

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
