import { Router, Request, Response, NextFunction } from 'express';
import { upload } from '../middleware/upload';
import * as leadService from '../services/leadService';

const router = Router();

// GET /api/leads — Get all leads globally
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const searchQuery = req.query.search as string | undefined;
    
    const result = await leadService.getAllLeads(ownerId, page, limit, searchQuery);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST /api/leads/upload/:campaignId — Upload CSV leads (+ optional media)
router.post(
  '/upload/:campaignId',
  upload.fields([
    { name: 'csv', maxCount: 1 },
    { name: 'media', maxCount: 1 },
  ]),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const campaignId = req.params.campaignId as string;
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };

      if (!files.csv || files.csv.length === 0) {
        res.status(400).json({ success: false, error: 'CSV file is required' });
        return;
      }

      const ownerId = req.user?.id || 'system';
      const csvFile = files.csv[0];
      const mediaFile = files.media ? files.media[0] : undefined;

      const result = await leadService.uploadLeads(
        ownerId,
        campaignId,
        csvFile.buffer,
        mediaFile
      );

      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/leads/:campaignId — Get leads for a campaign
router.get('/:campaignId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const campaignId = req.params.campaignId as string;
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;

    const result = await leadService.getLeadsByCampaign(ownerId, campaignId, page, limit);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST /api/leads/:leadId/send — Send an individual lead
router.post('/:leadId/send', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const leadId = req.params.leadId as string;
    const { force } = req.body;
    
    const result = await leadService.sendLead(ownerId, leadId, force);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/leads/:leadId
router.delete('/:leadId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ownerId = req.user?.id || 'system';
    const leadId = req.params.leadId as string;
    const result = await leadService.deleteLead(ownerId, leadId);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
