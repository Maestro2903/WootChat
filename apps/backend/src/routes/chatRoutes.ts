import { Router, Request, Response, NextFunction } from 'express';
import {
  fetchChats,
  fetchMessages,
  markMessageAsRead,
  sendChatReply,
} from '../services/evolution/chats';

const router = Router();

// ──────────────────────────────────────────
// GET /api/chats/debug — Raw Evolution API dump (dev only)
// Helps diagnose what fields the instance actually returns
// ──────────────────────────────────────────
router.get('/debug', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const { env } = await import('../config/env');
    const instance = encodeURIComponent(env.evolutionInstanceName);
    const h = { 'Content-Type': 'application/json', apikey: env.evolutionApiKey };

    // Raw findChats
    const chatsRes = await fetch(`${env.evolutionApiUrl}/chat/findChats/${instance}`, {
      method: 'POST', headers: h, body: JSON.stringify({}),
    });
    const chatsRaw = await chatsRes.json();

    // Raw findContacts
    const contactsRes = await fetch(`${env.evolutionApiUrl}/chat/findContacts/${instance}`, {
      method: 'POST', headers: h, body: JSON.stringify({}),
    });
    const contactsRaw = await contactsRes.json();

    // Sample incoming messages (fromMe=false) — primary name source after the pushName-corruption bug
    const msgsRes = await fetch(`${env.evolutionApiUrl}/chat/findMessages/${instance}`, {
      method: 'POST', headers: h,
      body: JSON.stringify({ where: { key: { fromMe: false } }, limit: 5 }),
    });
    const msgsRaw = await msgsRes.json();

    res.json({
      chats_status: chatsRes.status,
      chats_sample: Array.isArray(chatsRaw) ? chatsRaw.slice(0, 3) : chatsRaw,
      contacts_status: contactsRes.status,
      contacts_sample: Array.isArray(contactsRaw) ? contactsRaw.slice(0, 3) : contactsRaw,
      msgs_incoming_status: msgsRes.status,
      msgs_incoming_sample: (() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        function toArr(v: any): any[] {
          if (Array.isArray(v)) return v;
          if (v && typeof v === 'object') {
            for (const k of ['records', 'messages', 'data', 'items', 'results']) {
              if (v[k] !== undefined) return toArr(v[k]);
            }
          }
          return [];
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return toArr(msgsRaw).slice(0, 3).map((m: any) => ({
          remoteJid: m.key?.remoteJid,
          fromMe: m.key?.fromMe,
          pushName: m.pushName,
          preview: m.message?.conversation?.slice(0, 60),
        }));
      })(),
    });
  } catch (err) {
    next(err);
  }
});

// ──────────────────────────────────────────
// GET /api/chats — List all chats (enriched with contact names)
// ──────────────────────────────────────────
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await fetchChats();
    if (!result.success) {
      res.status(502).json({ success: false, error: result.error });
      return;
    }
    res.json({ success: true, data: result.data });
  } catch (err) {
    next(err);
  }
});

// ──────────────────────────────────────────
// GET /api/chats/:remoteJid/messages — Fetch messages for a chat
// Query: ?limit=50
// ──────────────────────────────────────────
router.get('/:remoteJid/messages', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const remoteJid = decodeURIComponent(req.params.remoteJid);
    const limit = parseInt((req.query.limit as string) || '50', 10);

    const result = await fetchMessages(remoteJid, limit);

    if (!result.success) {
      res.status(502).json({ success: false, error: result.error });
      return;
    }

    res.json({ success: true, data: result.data });
  } catch (err) {
    next(err);
  }
});

// ──────────────────────────────────────────
// POST /api/chats/:remoteJid/read — Mark a message as read
// Body: { messageId, fromMe }
// ──────────────────────────────────────────
router.post('/:remoteJid/read', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const remoteJid = decodeURIComponent(req.params.remoteJid);
    const { messageId, fromMe } = req.body;

    if (!messageId) {
      res.status(400).json({ success: false, error: 'messageId is required' });
      return;
    }

    const result = await markMessageAsRead(remoteJid, messageId, !!fromMe);

    if (!result.success) {
      res.status(502).json({ success: false, error: result.error });
      return;
    }

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ──────────────────────────────────────────
// POST /api/chats/:remoteJid/send — Send a reply
// Body: { text }
// ──────────────────────────────────────────
router.post('/:remoteJid/send', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const remoteJid = decodeURIComponent(req.params.remoteJid);
    const { text } = req.body;

    if (!text || !text.trim()) {
      res.status(400).json({ success: false, error: 'text is required' });
      return;
    }

    const result = await sendChatReply(remoteJid, text.trim());

    if (!result.success) {
      res.status(502).json({ success: false, error: result.error });
      return;
    }

    res.json({ success: true, data: result.response });
  } catch (err) {
    next(err);
  }
});

export default router;
