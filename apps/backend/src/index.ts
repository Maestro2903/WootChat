import express from 'express';
import cors from 'cors';
import path from 'path';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import campaignRoutes from './routes/campaignRoutes';
import campaignStepRoutes from './routes/campaignStepRoutes';
import leadRoutes from './routes/leadRoutes';
import queueRoutes from './routes/queueRoutes';
import messageLogRoutes from './routes/messageLogRoutes';
import templateRoutes from './routes/templateRoutes';
import chatRoutes from './routes/chatRoutes';
import webhookRoutes from './routes/webhookRoutes';
import { getConnectionState } from './services/evolution/session';

const app = express();

// ──────────────────────────────────────────
// Middleware
// ──────────────────────────────────────────

app.use(cors({
  origin: env.frontendUrl,
  credentials: true,
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files statically
app.use('/uploads', express.static(env.uploadDir));

// ──────────────────────────────────────────
// Routes
// ──────────────────────────────────────────

// Health check
app.get('/api/health', async (_req, res) => {
  const evolution = await getConnectionState();
  res.json({
    success: true,
    data: {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      evolution: {
        connected: evolution.connected,
        state: evolution.state,
      },
    },
  });
});

app.use('/api/campaigns', campaignRoutes);
app.use('/api/campaigns/:id/steps', campaignStepRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/queue', queueRoutes);
app.use('/api/logs', messageLogRoutes);
app.use('/api/templates', templateRoutes);
app.use('/api/chats', chatRoutes);
app.use('/api/webhook', webhookRoutes);

// ──────────────────────────────────────────
// Error Handling
// ──────────────────────────────────────────

app.use(errorHandler);

// ──────────────────────────────────────────
// Start Server
// ──────────────────────────────────────────

app.listen(env.port, () => {
  console.log(`
  ╔══════════════════════════════════════════╗
  ║  WhatsApp Outreach API Server            ║
  ║  Running on port ${env.port}                  ║
  ║  Health: http://localhost:${env.port}/api/health  ║
  ╚══════════════════════════════════════════╝
  `);
});

export default app;
