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
import { optionalAuth, requireAuth } from './middleware/auth';
import { checkDatabaseConnection } from './config/database';

const app = express();

// Wait for database connection before proceeding
checkDatabaseConnection().catch(err => {
  console.error('Fatal: Database connection failed during startup');
  process.exit(1);
});

// ──────────────────────────────────────────
// Middleware
// ──────────────────────────────────────────

app.use(cors({
  origin: env.frontendUrl,
  credentials: true,
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Phase A: Auth Hardening - Optional Auth globally validates JWTs but doesn't block
// This ensures `req.user` is populated for migration testing without breaking local/anon flows
app.use(optionalAuth);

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

app.use('/api/campaigns', requireAuth, campaignRoutes);
app.use('/api/campaigns/:id/steps', requireAuth, campaignStepRoutes);
app.use('/api/leads', requireAuth, leadRoutes);
app.use('/api/queue', requireAuth, queueRoutes);
app.use('/api/logs', requireAuth, messageLogRoutes);
app.use('/api/templates', requireAuth, templateRoutes);
app.use('/api/chats', requireAuth, chatRoutes);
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
