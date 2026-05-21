import { Router } from 'express';
import { handleEvolutionWebhook } from '../controllers/webhookController';

const router = Router();

/**
 * POST /api/webhook/evolution
 * Receives incoming message events from Evolution API.
 * Register this URL in your Evolution API instance webhook settings.
 */
router.post('/evolution', handleEvolutionWebhook);

export default router;
