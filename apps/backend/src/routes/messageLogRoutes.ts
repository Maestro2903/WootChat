import { Router, Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { messageQueue } from '../config/queue';
import { createError } from '../middleware/errorHandler';

const router = Router();

// GET /api/logs/:campaignId — Get message logs for a campaign
router.get('/:campaignId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { campaignId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const skip = (page - 1) * limit;

    // Get all lead IDs for this campaign
    const leads = await prisma.lead.findMany({
      where: { campaignId },
      select: { id: true },
    });

    const leadIds = leads.map((l) => l.id);

    const [logs, total] = await Promise.all([
      prisma.messageLog.findMany({
        where: { leadId: { in: leadIds } },
        orderBy: { sentAt: 'desc' },
        skip,
        take: limit,
        include: {
          lead: {
            select: { businessName: true, phoneNumber: true },
          },
        },
      }),
      prisma.messageLog.count({
        where: { leadId: { in: leadIds } },
      }),
    ]);

    res.json({
      success: true,
      data: logs,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/logs/:leadId/retry — Retry sending a message to a failed lead
router.post('/:leadId/retry', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { leadId } = req.params;

    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      include: { campaign: true },
    });

    if (!lead) {
      throw createError('Lead not found', 404);
    }

    if (lead.status !== 'failed') {
      throw createError('Lead is not in failed state', 400);
    }

    // Reset lead status
    await prisma.lead.update({
      where: { id: leadId },
      data: { status: 'queued', errorMessage: null },
    });

    // Re-add to queue
    await messageQueue.add(`retry-${leadId}`, {
      leadId: lead.id,
      campaignId: lead.campaignId,
      businessName: lead.businessName,
      phoneNumber: lead.phoneNumber,
      messageTemplate: lead.campaign.messageTemplate,
      mediaUrl: lead.campaign.mediaUrl,
      mediaType: lead.campaign.mediaType,
      dailyLimit: lead.campaign.dailyLimit,
      minDelay: lead.campaign.minDelay,
      maxDelay: lead.campaign.maxDelay,
    }, {
      delay: Math.floor(Math.random() * (180 - 45 + 1) + 45) * 1000,
    });

    res.json({ success: true, message: 'Message retry queued' });
  } catch (err) {
    next(err);
  }
});

export default router;
