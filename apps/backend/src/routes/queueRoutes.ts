import { Router, Request, Response, NextFunction } from 'express';
import * as queueService from '../services/queueService';

const router = Router();

// GET /api/queue/stats — Get queue statistics
router.get('/stats', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const stats = await queueService.getQueueStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
});

// GET /api/queue/failed — Get failed jobs
router.get('/failed', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const start = parseInt(req.query.start as string) || 0;
    const end = parseInt(req.query.end as string) || 20;
    const jobs = await queueService.getFailedJobs(start, end);
    res.json({ success: true, data: jobs });
  } catch (err) {
    next(err);
  }
});

// POST /api/queue/retry/:jobId — Retry a failed job
router.post('/retry/:jobId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    await queueService.retryJob(req.params.jobId as string);
    res.json({ success: true, message: 'Job retried successfully' });
  } catch (err) {
    next(err);
  }
});

// POST /api/queue/pause — Pause the queue
router.post('/pause', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await queueService.pauseQueue();
    res.json({ success: true, message: 'Queue paused' });
  } catch (err) {
    next(err);
  }
});

// POST /api/queue/resume — Resume the queue
router.post('/resume', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await queueService.resumeQueue();
    res.json({ success: true, message: 'Queue resumed' });
  } catch (err) {
    next(err);
  }
});

export default router;
