import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

// Prisma reads DATABASE_URL from env automatically.
// Production: Neon PostgreSQL via DATABASE_URL
// Local dev: SQLite via .env DATABASE_URL (file:./dev.db)
export const db = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;
