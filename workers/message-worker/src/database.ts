import { PrismaClient } from './generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL || 'postgresql://outreach:outreach@localhost:5432/outreach_db',
});

export const prisma = new PrismaClient({ adapter });
