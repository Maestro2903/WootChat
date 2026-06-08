/**
 * Evolution API Client Tests
 *
 * Covers:
 *   - packages/core/src/evolution/sendMessage.ts   (sendTextMessage)
 *   - packages/core/src/evolution/sendMedia.ts     (sendMediaMessage)
 *   - packages/core/src/evolution/session.ts       (getConnectionState, connectInstance)
 *   - packages/core/src/evolution/chats.ts         (fetchChats, fetchMessages, markMessageAsRead, sendChatReply)
 *
 * Strategy: stub global `fetch` to simulate Evolution API responses.
 * No real network or Supabase calls are required.
 */

import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';

beforeAll(() => {
  // Stub env vars at test time so the env module picks them up.
  // We can't set these above the import statement (hoisting), and the
  // dotenv-cli loaded .env values would otherwise win.
  vi.stubEnv('EVOLUTION_API_KEY', 'test-evolution-key');
  vi.stubEnv('EVOLUTION_API_URL', 'http://localhost:8080');
  vi.stubEnv('EVOLUTION_INSTANCE_NAME', 'test-instance');
  vi.stubEnv('REDIS_PASSWORD', 'test-redis-pw');
  vi.stubEnv('UPLOAD_DIR', '/tmp/uploads');
});

import { sendTextMessage } from '@outreach/core/src/evolution/sendMessage';
import { sendMediaMessage } from '@outreach/core/src/evolution/sendMedia';
import { getConnectionState, connectInstance } from '@outreach/core/src/evolution/session';
import { fetchChats, fetchMessages, markMessageAsRead, sendChatReply } from '@outreach/core/src/evolution/chats';

// ── fetch stub helper ────────────────────────────────────────────────────────
function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  return vi.spyOn(global, 'fetch').mockImplementation((input, init) => {
    const url = typeof input === 'string' ? input : (input as URL).toString();
    return Promise.resolve(handler(url, init));
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function emptyResponse(status = 204): Response {
  return new Response(null, { status });
}

afterEach(() => {
  vi.restoreAllMocks();
});

// ═══════════════════════════════════════════════════════════════════════════
// sendTextMessage
// ═══════════════════════════════════════════════════════════════════════════

describe('Evolution — sendTextMessage', () => {
  it('POSTs to /message/sendText with stripped + prefix', async () => {
    const fetchSpy = mockFetch((url, init) => {
      expect(url).toMatch(/\/message\/sendText\//);
      expect(init?.method).toBe('POST');
      const body = JSON.parse((init?.body as string) ?? '{}');
      expect(body).toEqual({ number: '919999999999', text: 'Hello world' });
      return jsonResponse({ key: { id: 'msg-1' } });
    });

    const result = await sendTextMessage('+919999999999', 'Hello world');
    expect(result.success).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('returns success on 2xx response with valid body', async () => {
    mockFetch(() => jsonResponse({ key: { id: 'evo-msg-abc' }, status: 'PENDING' }));
    const result = await sendTextMessage('+14155552671', 'test');
    expect(result.success).toBe(true);
    expect(result.response).toMatchObject({ key: { id: 'evo-msg-abc' } });
  });

  it('returns error on non-2xx with response payload', async () => {
    mockFetch(() => jsonResponse({ error: 'instance not connected' }, 503));
    const result = await sendTextMessage('+14155552671', 'test');
    expect(result.success).toBe(false);
    expect(result.error).toContain('503');
    expect(result.response).toMatchObject({ error: 'instance not connected' });
  });

  it('returns error on network failure', async () => {
    mockFetch(() => Promise.reject(new Error('ECONNREFUSED')));
    const result = await sendTextMessage('+14155552671', 'test');
    expect(result.success).toBe(false);
    expect(result.error).toContain('ECONNREFUSED');
  });

  it('strips leading + from phone number', async () => {
    let capturedBody: any = null;
    mockFetch((_url, init) => {
      capturedBody = JSON.parse((init?.body as string) ?? '{}');
      return jsonResponse({ ok: true });
    });
    await sendTextMessage('+447911123456', 'hi');
    expect(capturedBody.number).toBe('447911123456');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// sendMediaMessage
// ═══════════════════════════════════════════════════════════════════════════

describe('Evolution — sendMediaMessage', () => {
  it('uses sendMedia endpoint for image type with URL', async () => {
    let capturedUrl = '';
    mockFetch((url, init) => {
      capturedUrl = url;
      const body = JSON.parse((init?.body as string) ?? '{}');
      expect(body.mediatype).toBe('image');
      expect(body.media).toBe('https://example.com/cat.jpg');
      expect(body.caption).toBe('Look at this');
      return jsonResponse({ ok: true });
    });

    const result = await sendMediaMessage('+14155552671', 'https://example.com/cat.jpg', 'image', 'Look at this');
    expect(result.success).toBe(true);
    expect(capturedUrl).toContain('/message/sendMedia/');
  });

  it('uses sendDocument endpoint for document type', async () => {
    let capturedUrl = '';
    mockFetch((url) => {
      capturedUrl = url;
      return jsonResponse({ ok: true });
    });
    await sendMediaMessage('+14155552671', 'https://example.com/file.pdf', 'document');
    expect(capturedUrl).toContain('/message/sendDocument/');
  });

  it('returns error when local file does not exist', async () => {
    mockFetch(() => jsonResponse({ ok: true }));
    const result = await sendMediaMessage('+14155552671', '/uploads/missing.jpg', 'image');
    expect(result.success).toBe(false);
    expect(result.error).toContain('Media file not found');
  });

  it('omits caption when not provided', async () => {
    let body: any = null;
    mockFetch((_u, init) => {
      body = JSON.parse((init?.body as string) ?? '{}');
      return jsonResponse({ ok: true });
    });
    await sendMediaMessage('+14155552671', 'https://example.com/img.png', 'image');
    expect(body.caption).toBeUndefined();
    expect(body.fileName).toBeUndefined();
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// getConnectionState
// ═══════════════════════════════════════════════════════════════════════════

describe('Evolution — getConnectionState', () => {
  it('returns connected=true when state is "open"', async () => {
    mockFetch(() => jsonResponse({ instance: { state: 'open' } }));
    const result = await getConnectionState();
    expect(result.connected).toBe(true);
    expect(result.state).toBe('open');
  });

  it('returns connected=false when state is "close"', async () => {
    mockFetch(() => jsonResponse({ instance: { state: 'close' } }));
    const result = await getConnectionState();
    expect(result.connected).toBe(false);
    expect(result.state).toBe('close');
  });

  it('handles flat state field', async () => {
    mockFetch(() => jsonResponse({ state: 'connecting' }));
    const result = await getConnectionState();
    expect(result.state).toBe('connecting');
    expect(result.connected).toBe(false);
  });

  it('returns error on non-2xx', async () => {
    mockFetch(() => jsonResponse({ error: 'no such instance' }, 404));
    const result = await getConnectionState();
    expect(result.connected).toBe(false);
    expect(result.error).toContain('404');
  });

  it('returns error on network failure', async () => {
    mockFetch(() => Promise.reject(new Error('socket hang up')));
    const result = await getConnectionState();
    expect(result.connected).toBe(false);
    expect(result.error).toContain('socket hang up');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// connectInstance
// ═══════════════════════════════════════════════════════════════════════════

describe('Evolution — connectInstance', () => {
  it('returns qrCode from top-level base64', async () => {
    mockFetch(() => jsonResponse({ base64: 'data:image/png;base64,AAA' }));
    const result = await connectInstance();
    expect(result.success).toBe(true);
    expect(result.qrCode).toContain('data:image/png');
  });

  it('returns qrCode from nested qrcode.base64', async () => {
    mockFetch(() => jsonResponse({ qrcode: { base64: 'data:image/png;base64,BBB' } }));
    const result = await connectInstance();
    expect(result.success).toBe(true);
    expect(result.qrCode).toContain('BBB');
  });

  it('returns error on non-2xx', async () => {
    mockFetch(() => jsonResponse({ error: 'forbidden' }, 403));
    const result = await connectInstance();
    expect(result.success).toBe(false);
    expect(result.error).toContain('403');
  });

  it('returns error on network failure', async () => {
    mockFetch(() => Promise.reject(new Error('timeout')));
    const result = await connectInstance();
    expect(result.success).toBe(false);
    expect(result.error).toContain('timeout');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// fetchChats — name resolution, dedup, system JID filtering
// ═══════════════════════════════════════════════════════════════════════════

describe('Evolution — fetchChats', () => {
  it('normalizes a basic DM and resolves display name from incoming messages', async () => {
    mockFetch((url, init) => {
      const body = init?.body ? JSON.parse(init.body as string) : {};
      // findChats
      if (url.includes('chat/findChats')) {
        return jsonResponse([
          {
            id: 'chat-1',
            remoteJid: '919999999999@s.whatsapp.net',
            pushName: 'Old Name',
            unreadCount: 2,
            lastMessage: {
              key: { remoteJid: '919999999999@s.whatsapp.net', fromMe: false, id: 'm1' },
              message: { conversation: 'Hello there' },
              messageTimestamp: '1700000000',
            },
          },
        ]);
      }
      // findContacts
      if (url.includes('chat/findContacts')) {
        return jsonResponse([]);
      }
      // findMessages (for name map)
      if (url.includes('chat/findMessages')) {
        return jsonResponse([
          {
            key: { remoteJid: '919999999999@s.whatsapp.net', fromMe: false, id: 'm1' },
            pushName: 'Alice',
            messageTimestamp: '1700000000',
          },
        ]);
      }
      return jsonResponse([]);
    });

    const result = await fetchChats();
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    const chat = result.data![0];
    expect(chat.canonicalPhone).toBe('919999999999');
    expect(chat.displayName).toBe('Alice'); // msg pushName wins
    expect(chat.isGroup).toBe(false);
    expect(chat.lastMessageText).toBe('Hello there');
    expect(chat.lastMessageFromMe).toBe(false);
  });

  it('filters out system JIDs (status broadcast)', async () => {
    mockFetch((url) => {
      if (url.includes('chat/findChats')) {
        return jsonResponse([
          { id: 'c1', remoteJid: '0@s.whatsapp.net' }, // system
          { id: 'c2', remoteJid: 'status@broadcast' }, // broadcast
          {
            id: 'c3',
            remoteJid: '919999999999@s.whatsapp.net',
            lastMessage: { key: { remoteJid: '919999999999@s.whatsapp.net', fromMe: false, id: 'm1' } },
          },
        ]);
      }
      return jsonResponse([]);
    });

    const result = await fetchChats();
    expect(result.data).toHaveLength(1);
    expect(result.data![0].remoteJid).toBe('919999999999@s.whatsapp.net');
  });

  it('marks group chats with empty phone and isGroup=true', async () => {
    mockFetch((url) => {
      if (url.includes('chat/findChats')) {
        return jsonResponse([
          {
            id: 'g1',
            remoteJid: '120363408498338201@g.us',
            pushName: 'Project Team',
            isGroup: true,
            lastMessage: {
              key: { remoteJid: '120363408498338201@g.us', fromMe: false, id: 'm1' },
              message: { conversation: 'hi all' },
            },
          },
        ]);
      }
      return jsonResponse([]);
    });

    const result = await fetchChats();
    expect(result.data![0].isGroup).toBe(true);
    expect(result.data![0].canonicalPhone).toBe('');
    expect(result.data![0].phoneDisplay).toBe('');
  });

  it('deduplicates @s.whatsapp.net and @lid entries for the same phone', async () => {
    mockFetch((url) => {
      if (url.includes('chat/findChats')) {
        return jsonResponse([
          {
            id: 'lid-1',
            remoteJid: '269281715601547@lid',
            lastMessage: {
              key: { remoteJidAlt: '919999999999@s.whatsapp.net', remoteJid: '269281715601547@lid', fromMe: false, id: 'm1' },
              message: { conversation: 'hey' },
              messageTimestamp: '1700000000',
            },
          },
          {
            id: 'snet-1',
            remoteJid: '919999999999@s.whatsapp.net',
            lastMessage: {
              key: { remoteJid: '919999999999@s.whatsapp.net', fromMe: false, id: 'm2' },
              message: { conversation: 'hey 2' },
              messageTimestamp: '1700000100',
            },
          },
        ]);
      }
      return jsonResponse([]);
    });

    const result = await fetchChats();
    // Both collapse into one DM
    expect(result.data).toHaveLength(1);
    // Last-write-wins by timestamp
    expect(result.data![0].lastMessageText).toBe('hey 2');
  });

  it('returns error when findChats fails', async () => {
    mockFetch((url) => {
      if (url.includes('chat/findChats')) {
        return new Response('boom', { status: 500 });
      }
      return jsonResponse([]);
    });
    const result = await fetchChats();
    expect(result.success).toBe(false);
    expect(result.error).toContain('Failed to fetch chats');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// fetchMessages
// ═══════════════════════════════════════════════════════════════════════════

describe('Evolution — fetchMessages', () => {
  it('fetches messages for a remoteJid and dedupes by id+fromMe', async () => {
    mockFetch((url, init) => {
      const body = init?.body ? JSON.parse(init.body as string) : {};
      expect(body.where.key.remoteJid).toBe('919999999999@s.whatsapp.net');
      return jsonResponse([
        { key: { id: 'm1', fromMe: false, remoteJid: '919999999999@s.whatsapp.net' }, messageTimestamp: 100 },
        // duplicate — should be deduped
        { key: { id: 'm1', fromMe: false, remoteJid: '919999999999@s.whatsapp.net' }, messageTimestamp: 100 },
        { key: { id: 'm2', fromMe: true, remoteJid: '919999999999@s.whatsapp.net' }, messageTimestamp: 200 },
      ]);
    });

    const result = await fetchMessages('919999999999@s.whatsapp.net');
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    // sorted ascending by timestamp
    expect(result.data![0].key.id).toBe('m1');
    expect(result.data![1].key.id).toBe('m2');
  });

  it('handles wrapped response (records / data envelope)', async () => {
    mockFetch(() => jsonResponse({ records: [{ key: { id: 'a', fromMe: false, remoteJid: 'x' }, messageTimestamp: 1 }] }));
    const result = await fetchMessages('x');
    expect(result.data).toHaveLength(1);
  });

  it('returns error on non-2xx', async () => {
    mockFetch(() => new Response('bad', { status: 400 }));
    const result = await fetchMessages('x');
    expect(result.success).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// markMessageAsRead
// ═══════════════════════════════════════════════════════════════════════════

describe('Evolution — markMessageAsRead', () => {
  it('POSTs readMessages with correct shape', async () => {
    let capturedBody: any = null;
    mockFetch((_url, init) => {
      capturedBody = JSON.parse((init?.body as string) ?? '{}');
      return emptyResponse(200);
    });
    const result = await markMessageAsRead('919999999999@s.whatsapp.net', 'msg-1', false);
    expect(result.success).toBe(true);
    expect(capturedBody.readMessages).toEqual([
      { remoteJid: '919999999999@s.whatsapp.net', fromMe: false, id: 'msg-1' },
    ]);
  });

  it('returns error on non-2xx', async () => {
    mockFetch(() => jsonResponse({ error: 'bad' }, 400));
    const result = await markMessageAsRead('x', 'y', false);
    expect(result.success).toBe(false);
    expect(result.error).toContain('400');
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// sendChatReply
// ═══════════════════════════════════════════════════════════════════════════

describe('Evolution — sendChatReply', () => {
  it('strips @s.whatsapp.net for DM sends', async () => {
    let body: any = null;
    mockFetch((_url, init) => {
      body = JSON.parse((init?.body as string) ?? '{}');
      return jsonResponse({ ok: true });
    });
    const result = await sendChatReply('919999999999@s.whatsapp.net', 'hi');
    expect(result.success).toBe(true);
    expect(body.number).toBe('919999999999');
  });

  it('strips @lid suffix', async () => {
    let body: any = null;
    mockFetch((_url, init) => {
      body = JSON.parse((init?.body as string) ?? '{}');
      return jsonResponse({ ok: true });
    });
    await sendChatReply('269281715601547@lid', 'hi');
    expect(body.number).toBe('269281715601547');
  });

  it('keeps full @g.us JID for group sends', async () => {
    let body: any = null;
    mockFetch((_url, init) => {
      body = JSON.parse((init?.body as string) ?? '{}');
      return jsonResponse({ ok: true });
    });
    await sendChatReply('120363408498338201@g.us', 'hi all');
    expect(body.number).toBe('120363408498338201@g.us');
  });

  it('returns error on non-2xx', async () => {
    mockFetch(() => jsonResponse({ error: 'forbidden' }, 403));
    const result = await sendChatReply('x', 'y');
    expect(result.success).toBe(false);
    expect(result.error).toContain('403');
  });
});
