import { Router, Request, Response, NextFunction } from 'express';
import * as campaignService from '../services/campaignService';

const router = Router();

// POST /api/campaigns — Create a new campaign
router.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, messageTemplate, mediaUrl, mediaType, dailyLimit, minDelay, maxDelay } = req.body;
    const ownerId = req.user?.id || 'system';

    if (!name || !messageTemplate) {
      res.status(400).json({ success: false, error: 'name and messageTemplate are required' });
      return;
    }

    const campaign = await campaignService.createCampaign(ownerId, {
      name,
      messageTemplate,
      mediaUrl,
      mediaType,
      dailyLimit,
      minDelay,
      maxDelay,
    });

    res.status(201).json({ success: true, data: campaign });
  } catch (err) {
    next(err);
  }
});

// GET /api/campaigns — List all campaigns
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const campaigns = await campaignService.getCampaigns(ownerId);
    res.json({ success: true, data: campaigns });
  } catch (err) {
    next(err);
  }
});

// GET /api/campaigns/:id — Get campaign detail
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const campaign = await campaignService.getCampaignById(req.params.id as string, ownerId);
    res.json({ success: true, data: campaign });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/campaigns/:id — Update campaign fields
router.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const campaign = await campaignService.updateCampaign(req.params.id as string, ownerId, req.body);
    res.json({ success: true, data: campaign });
  } catch (err) {
    next(err);
  }
});

// POST /api/campaigns/:id/start — Start a campaign
router.post('/:id/start', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const result = await campaignService.startCampaign(req.params.id as string, ownerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// POST /api/campaigns/:id/pause — Pause a campaign
router.post('/:id/pause', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const result = await campaignService.pauseCampaign(req.params.id as string, ownerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// POST /api/campaigns/:id/resume — Resume a campaign
router.post('/:id/resume', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const result = await campaignService.resumeCampaign(req.params.id as string, ownerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// POST /api/campaigns/:id/reset — Reset a campaign
router.post('/:id/reset', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const result = await campaignService.resetCampaign(req.params.id as string, ownerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/campaigns/:id — Delete a campaign
router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const result = await campaignService.deleteCampaign(req.params.id as string, ownerId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
