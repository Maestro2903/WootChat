import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  await prisma.lead.updateMany({
    data: {
      status: 'pending',
      errorMessage: null,
      currentStepNumber: 0,
      lastSentAt: null
    }
  });
  await prisma.campaign.updateMany({
    data: {
      status: 'draft'
    }
  });
  console.log('All leads and campaigns have been reset to pending/draft.');
}

main().catch(console.error).finally(() => prisma.$disconnect());
