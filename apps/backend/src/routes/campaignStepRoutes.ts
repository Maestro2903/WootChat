import { Router, Request, Response, NextFunction } from 'express';
import * as campaignStepService from '../services/campaignStepService';

const router = Router({ mergeParams: true });

// GET /api/campaigns/:id/steps — Get all steps for a campaign
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const steps = await campaignStepService.getSteps(req.params.id);
    res.json({ success: true, data: steps });
  } catch (err) {
    next(err);
  }
});

// PUT /api/campaigns/:id/steps — Bulk-upsert the entire step sequence
router.put('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { steps } = req.body;

    if (!steps) {
      res.status(400).json({ success: false, error: 'steps array is required in body' });
      return;
    }

    const result = await campaignStepService.upsertSteps(req.params.id, steps);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
