import { Router, Request, Response, NextFunction } from 'express';
import { getSupabaseAdmin } from '../config/supabase';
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

    const supabase = getSupabaseAdmin()!;

    // Get all lead IDs for this campaign
    const { data: leads, error: leadsError } = await supabase
      .from('leads')
      .select('id')
      .eq('campaign_id', campaignId);

    if (leadsError) throw leadsError;

    const leadIds = (leads || []).map((l) => l.id);

    if (leadIds.length === 0) {
      return res.json({
        success: true,
        data: [],
        total: 0,
        page,
        limit,
        totalPages: 0,
      });
    }

    const { data: logs, count, error: logsError } = await supabase
      .from('message_logs')
      .select(`
        id, lead_id, message, status, sent_at, response,
        lead:leads ( business_name, phone_number )
      `, { count: 'exact' })
      .in('lead_id', leadIds)
      .order('sent_at', { ascending: false })
      .range(skip, skip + limit - 1);

    if (logsError) throw logsError;

    // Map snake_case response to camelCase
    const formattedLogs = (logs || []).map(log => ({
      id: log.id,
      leadId: log.lead_id,
      message: log.message,
      status: log.status,
      sentAt: log.sent_at,
      response: log.response,
      lead: log.lead ? {
        businessName: (log.lead as any).business_name || (log.lead as any)[0]?.business_name,
        phoneNumber: (log.lead as any).phone_number || (log.lead as any)[0]?.phone_number,
      } : null,
    }));

    const total = count || 0;

    res.json({
      success: true,
      data: formattedLogs,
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
    const supabase = getSupabaseAdmin()!;

    const { data: lead, error: leadError } = await supabase
      .from('leads')
      .select(`*, campaign:campaigns(*)`)
      .eq('id', leadId)
      .single();

    if (leadError || !lead) {
      throw createError('Lead not found', 404);
    }

    if (lead.status !== 'failed') {
      throw createError('Lead is not in failed state', 400);
    }

    // Reset lead status
    const { error: updateError } = await supabase
      .from('leads')
      .update({ status: 'queued', error_message: null })
      .eq('id', leadId);

    if (updateError) throw updateError;

    const campaign = lead.campaign;

    // Re-add to queue
    await messageQueue.add(`retry-${leadId}`, {
      leadId: lead.id,
      campaignId: lead.campaign_id,
      businessName: lead.business_name,
      phoneNumber: lead.phone_number,
      messageTemplate: campaign.message_template,
      mediaUrl: campaign.media_url,
      mediaType: campaign.media_type,
      dailyLimit: campaign.daily_limit,
      minDelay: campaign.min_delay,
      maxDelay: campaign.max_delay,
    }, {
      delay: Math.floor(Math.random() * (180 - 45 + 1) + 45) * 1000,
    });

    res.json({ success: true, message: 'Message retry queued' });
  } catch (err) {
    next(err);
  }
});

export default router;
