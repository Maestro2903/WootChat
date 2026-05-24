

// ──────────────────────────────────────────────────────────────────────────────
// Public Types
// ──────────────────────────────────────────────────────────────────────────────

/** Normalised chat object returned to the frontend. */
export interface EvolutionChat {
  id: string;                  // stable React key (internal CUID or remoteJid)
  remoteJid: string;           // canonical JID used to fetch messages
  canonicalPhone: string;      // digits-only E.164, e.g. "919884410006" — "" for groups
  displayName: string;         // always human-readable — never a raw JID / placeholder
  phoneDisplay: string;        // "+919884410006" or "" for groups
  isGroup: boolean;
  unreadCount: number;
  profilePicUrl: string | null;
  lastMessageText: string;
  lastMessageFromMe: boolean;
  lastMessageTimestamp: number; // Unix ms
  updatedAt: string;
}

export interface EvolutionMessage {
  id: string;
  key: {
    remoteJid: string;
    fromMe: boolean;
    id: string;
    remoteJidAlt?: string;
  };
  pushName?: string | null;
  message?: {
    conversation?: string;
    extendedTextMessage?: { text?: string };
    imageMessage?: { caption?: string; url?: string };
    videoMessage?: { caption?: string };
    documentMessage?: { title?: string };
    audioMessage?: Record<string, unknown>;
    stickerMessage?: Record<string, unknown>;
    reactionMessage?: { text?: string };
  };
  messageType?: string;
  messageTimestamp?: number | string;
  status?: string;
  source?: string;
}

// ──────────────────────────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────────────────────────

/**
 * pushName values that are NOT real contact names.
 * Evolution API sets "Você" (Portuguese "You") when it can't resolve the name.
 */
const PLACEHOLDER_NAMES = new Set([
  'você', 'voce', 'você', 'you', '~', '.', '',
]);

/** WhatsApp system / broadcast JIDs — always excluded from the inbox. */
const SYSTEM_JIDS = new Set([
  '0@s.whatsapp.net',
  'status@broadcast',
]);

// ──────────────────────────────────────────────────────────────────────────────
// Pure helpers
// ──────────────────────────────────────────────────────────────────────────────

function isPlaceholder(name: string | null | undefined): boolean {
  if (name == null) return true;
  const t = name.trim();
  if (!t) return true;
  if (PLACEHOLDER_NAMES.has(t.toLowerCase())) return true;
  // Pure digit strings ≥ 10 chars are raw phone/LID numbers, not human names
  if (/^\d{10,}$/.test(t)) return true;
  return false;
}

/**
 * Extract canonical phone digits from any JID.
 *   "919884410006@s.whatsapp.net" → "919884410006"
 *   "120363408498338201@g.us"     → ""  (groups have no phone)
 *   "269281715601547@lid"         → ""  (LID ≠ phone number)
 *   "0@s.whatsapp.net"            → "SYSTEM"
 */
function normalizePhone(jid: string | null | undefined): string {
  if (!jid) return '';
  if (SYSTEM_JIDS.has(jid)) return 'SYSTEM';
  if (jid.endsWith('@g.us')) return '';
  if (jid.endsWith('@lid')) return '';
  if (jid.endsWith('@broadcast')) return 'SYSTEM';

  const num = jid.replace(/@s\.whatsapp\.net$/, '');
  if (/^\d{7,}$/.test(num)) return num;
  return '';
}

function formatPhone(canonical: string): string {
  if (!canonical || canonical === 'SYSTEM') return '';
  return `+${canonical}`;
}

function toMs(val: number | string | undefined): number {
  if (!val) return 0;
  const n = Number(val);
  return n > 1e12 ? n : n * 1000;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractPreview(lm: any): string {
  if (!lm) return '';
  const m = lm.message;
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.title ||
    (m.audioMessage ? '🎵 Audio message' : '') ||
    (m.stickerMessage ? '🙂 Sticker' : '') ||
    (m.reactionMessage?.text ? `Reacted: ${m.reactionMessage.text}` : '') ||
    ''
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Request helpers
// ──────────────────────────────────────────────────────────────────────────────

function headers() {
  if (!process.env.EVOLUTION_API_KEY) throw new Error('EVOLUTION_API_KEY is not defined');
  return { 'Content-Type': 'application/json', apikey: process.env.EVOLUTION_API_KEY };
}

function instancePath(instanceName: string) {
  if (!instanceName) throw new Error('Instance name is required for multi-tenant architecture');
  return encodeURIComponent(instanceName);
}

async function evolutionPost<T>(path: string, instanceName: string, body: unknown): Promise<T> {
  const url = `${process.env.EVOLUTION_API_URL}/${path}/${instancePath(instanceName)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Evolution API ${path} → ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

// ──────────────────────────────────────────────────────────────────────────────
// Name Resolution
//
// Known Evolution API bug: findContacts returns empty pushName for contacts
// after outgoing messages are sent (fromMe=true upsert overwrites the name).
//
// The ONLY reliable source of contact names is INCOMING message pushName.
// When someone sends you a WhatsApp message, Baileys always captures their
// current display name in msg.pushName — and this is stored separately in the
// Message table (not overwritten by outgoing messages).
//
// Strategy:
//   1. Fetch findContacts for saved names (still useful for contacts that
//      have never sent a message to you, e.g. pure outreach leads).
//   2. Fetch a batch of RECENT incoming messages to build a JID→name map.
//      Incoming message pushName is the most reliable name source.
//   3. Merge: incoming message name wins > saved contact name > lastMessage pushName > phone.
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Build two name maps from the contacts table.
 * Returns { byRemoteJid, byPhone }.
 * Non-fatal: returns empty maps on error.
 */
async function buildContactsMaps(instanceName: string): Promise<{
  byRemoteJid: Map<string, string>;
  byPhone: Map<string, string>;
}> {
  const byRemoteJid = new Map<string, string>();
  const byPhone = new Map<string, string>();

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw: any = await evolutionPost('chat/findContacts', instanceName, {});
    const contacts = Array.isArray(raw) ? raw : (raw?.data ?? []);

    for (const c of contacts) {
      const jid = c.remoteJid as string | undefined;
      if (!jid) continue;
      if (jid.endsWith('@g.us')) continue; // groups — don't pollute DM name maps

      // Evolution API field names across versions: pushName, name, fullName, verifiedName
      const savedName = (c.name ?? c.fullName ?? c.verifiedName) as string | undefined;
      const pushName  = c.pushName as string | undefined;
      const bestName  = (!isPlaceholder(savedName) ? savedName : null)
                     ?? (!isPlaceholder(pushName)  ? pushName  : null);
      if (!bestName) continue;

      byRemoteJid.set(jid, bestName);
      const phone = normalizePhone(jid);
      if (phone && phone !== 'SYSTEM') byPhone.set(phone, bestName);
    }
  } catch {
    // non-fatal
  }

  return { byRemoteJid, byPhone };
}

/**
 * Build a JID→name map by scanning RECENT INCOMING messages.
 *
 * This is the primary fix for the Evolution API pushName-corruption bug.
 * Incoming messages always carry the sender's current WhatsApp display name
 * (msg.pushName), which is NOT affected by the fromMe upsert corruption.
 *
 * We fetch the most recent 500 incoming messages across all chats, then
 * index them by remoteJid. We also build a byPhone map for cross-JID-type
 * matching (@lid ↔ @s.whatsapp.net).
 *
 * Non-fatal: returns empty maps on error.
 */
async function buildMsgNameMaps(instanceName: string): Promise<{
  byRemoteJid: Map<string, string>;
  byPhone: Map<string, string>;
}> {
  const byRemoteJid = new Map<string, string>();
  const byPhone     = new Map<string, string>();

  try {
    // Fetch recent incoming messages (fromMe=false) sorted by most recent.
    // Evolution API may ignore the fromMe filter on some versions, so we
    // also filter client-side below.
    const raw = await evolutionPost<unknown>('chat/findMessages', instanceName, {
      where: { key: { fromMe: false } },
      limit: 500,
    });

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

    const msgs = toArr(raw);

    for (const msg of msgs) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const m = msg as any;
      // Only process incoming messages
      if (m.key?.fromMe === true) continue;

      const jid  = m.key?.remoteJid as string | undefined;
      const name = m.pushName as string | undefined;
      if (!jid || isPlaceholder(name)) continue;

      // Index by JID — last writer wins (messages come in newest-first in many versions)
      // Only update if we don't already have a name (first seen = most recent = best)
      if (!byRemoteJid.has(jid)) {
        byRemoteJid.set(jid, name!);
        const phone = normalizePhone(jid);
        if (phone && phone !== 'SYSTEM' && !byPhone.has(phone)) {
          byPhone.set(phone, name!);
        }
      }
    }
  } catch {
    // non-fatal
  }

  return { byRemoteJid, byPhone };
}

// ──────────────────────────────────────────────────────────────────────────────
// Chat normalisation
// ──────────────────────────────────────────────────────────────────────────────

interface NameMaps {
  contacts: { byRemoteJid: Map<string, string>; byPhone: Map<string, string> };
  messages: { byRemoteJid: Map<string, string>; byPhone: Map<string, string> };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalizeChat(raw: any, maps: NameMaps): EvolutionChat | null {
  const remoteJid: string = raw.remoteJid ?? '';
  if (!remoteJid) return null;
  if (SYSTEM_JIDS.has(remoteJid)) return null;
  if (remoteJid.endsWith('@broadcast')) return null;
  // Phantom @lid records with no message history — skip
  if (remoteJid.endsWith('@lid') && !raw.lastMessage) return null;

  const lm = raw.lastMessage;
  const isGroup = !!(
    raw.isGroup ||
    String(raw.isGroup) === 'true' ||
    remoteJid.endsWith('@g.us')
  );

  // ── Canonical phone ────────────────────────────────────────────────────────
  const altJid: string = lm?.key?.remoteJidAlt ?? '';
  const canonicalPhone = isGroup
    ? ''
    : (normalizePhone(altJid) || normalizePhone(remoteJid));

  // ── Display name ───────────────────────────────────────────────────────────
  let displayName: string;

  if (isGroup) {
    displayName =
      (!isPlaceholder(raw.pushName) ? raw.pushName : null) ??
      (!isPlaceholder(raw.name) ? raw.name : null) ??
      'Group';
  } else {
    // Priority order (most reliable → least reliable):
    //  1. Incoming-message pushName by canonical phone  (fixes the corruption bug)
    //  2. Incoming-message pushName by exact JID
    //  3. Saved contact name by canonical phone
    //  4. Saved contact name by exact JID or altJid
    //  5. lastMessage.pushName (may be empty if last msg was fromMe)
    //  6. Formatted phone number (always something readable)
    //  7. JID numeric fragment (last resort before raw JID)

    const msgByPhone  = canonicalPhone ? maps.messages.byPhone.get(canonicalPhone)    : undefined;
    const msgByJid    = maps.messages.byRemoteJid.get(remoteJid)
                     ?? (altJid ? maps.messages.byRemoteJid.get(altJid) : undefined);

    const ctByPhone   = canonicalPhone ? maps.contacts.byPhone.get(canonicalPhone)    : undefined;
    const ctByJid     = maps.contacts.byRemoteJid.get(remoteJid)
                     ?? (altJid ? maps.contacts.byRemoteJid.get(altJid) : undefined);

    const fromLastMsg = !isPlaceholder(lm?.pushName) ? (lm?.pushName as string) : null;

    // Numeric fragment from JID — ONLY for @s.whatsapp.net, never for @lid.
    // @lid identifiers (e.g. "269281715601547@lid") look numeric but are WhatsApp
    // internal Linked IDs, NOT real phone numbers. Displaying them as "+269281715601547"
    // is misleading. Real E.164 numbers are 7-15 digits; LIDs are often 15-18 digits.
    const jidFragment = (() => {
      // Never extract a numeric "phone" from a @lid JID — it's an internal identifier
      if (remoteJid.endsWith('@lid') && !altJid) return '';
      const base = (altJid || remoteJid).split('@')[0];
      // Accept only genuine phone-length numerics (7-15 digits per E.164)
      if (base && /^\d+$/.test(base) && base.length >= 7 && base.length <= 15) return `+${base}`;
      return '';
    })();

    displayName =
      msgByPhone  ||
      msgByJid    ||
      ctByPhone   ||
      ctByJid     ||
      fromLastMsg ||
      (canonicalPhone ? formatPhone(canonicalPhone) : '') ||
      jidFragment  ||
      // For @lid chats we couldn't resolve at all, show a generic label rather
      // than the raw JID string (e.g. "269281715601547@lid").
      (remoteJid.endsWith('@lid') ? 'Unknown Contact' : remoteJid);
  }

  const phoneDisplay      = isGroup ? '' : (canonicalPhone ? formatPhone(canonicalPhone) : '');
  const lastMessageTimestamp = toMs(lm?.messageTimestamp);
  const stableId          = raw.id ?? remoteJid;

  return {
    id: stableId,
    remoteJid,
    canonicalPhone,
    displayName,
    phoneDisplay,
    isGroup,
    unreadCount: raw.unreadCount ?? 0,
    profilePicUrl: raw.profilePicUrl ?? null,
    lastMessageText: extractPreview(lm),
    lastMessageFromMe: lm?.key?.fromMe ?? false,
    lastMessageTimestamp,
    updatedAt: raw.updatedAt ?? '',
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Deduplication
// ──────────────────────────────────────────────────────────────────────────────

/**
 * WhatsApp @lid addressing causes Evolution to store the SAME person twice:
 *   - @s.whatsapp.net record (old contact sync)
 *   - @lid record (recent multi-device delivery)
 *
 * Strategy: group DMs by canonicalPhone, keep the most recent message,
 * merge the best available display name.
 */
function deduplicateChats(chats: EvolutionChat[]): EvolutionChat[] {
  const groups = chats.filter(c => c.isGroup);
  const dms    = chats.filter(c => !c.isGroup);

  const phoneMap = new Map<string, EvolutionChat>();

  for (const chat of dms) {
    const key = chat.canonicalPhone || chat.remoteJid;
    const existing = phoneMap.get(key);

    if (!existing) {
      phoneMap.set(key, chat);
      continue;
    }

    const keepNew = chat.lastMessageTimestamp >= existing.lastMessageTimestamp;
    const winner  = keepNew ? chat : existing;
    const loser   = keepNew ? existing : chat;

    const mergedName = !isPlaceholder(winner.displayName)
      ? winner.displayName
      : (!isPlaceholder(loser.displayName) ? loser.displayName : winner.displayName);

    phoneMap.set(key, {
      ...winner,
      displayName: mergedName,
      profilePicUrl: winner.profilePicUrl ?? loser.profilePicUrl,
      unreadCount: (winner.unreadCount ?? 0) + (loser.unreadCount ?? 0),
    });
  }

  const all = [...groups, ...Array.from(phoneMap.values())].sort(
    (a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp
  );

  // Belt-and-suspenders: remove any duplicate ids (should not happen)
  const seenIds = new Set<string>();
  return all.filter(c => {
    if (seenIds.has(c.id)) return false;
    seenIds.add(c.id);
    return true;
  });
}

// ──────────────────────────────────────────────────────────────────────────────
// Service Functions (Public API)
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Fetch all chats, enriched with contact names from three sources:
 *   1. Recent incoming messages (most reliable — bypasses pushName corruption)
 *   2. Contacts table (useful for contacts who haven't messaged you)
 *   3. lastMessage.pushName fallback
 */
export async function fetchChats(instanceName: string): Promise<{
  success: boolean;
  data?: EvolutionChat[];
  error?: string;
}> {
  try {
    // Fire all three requests in parallel for speed
    const [rawChatsResult, contactsMaps, messageMaps] = await Promise.allSettled([
      evolutionPost<unknown>('chat/findChats', instanceName, {}),
      buildContactsMaps(instanceName),
      buildMsgNameMaps(instanceName),
    ]);

    if (rawChatsResult.status === 'rejected') {
      return {
        success: false,
        error: `Failed to fetch chats: ${rawChatsResult.reason?.message ?? 'Unknown error'}`,
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawData: any = rawChatsResult.value;
    const rawChats: unknown[] = Array.isArray(rawData) ? rawData : (rawData?.data ?? []);

    const maps: NameMaps = {
      contacts: contactsMaps.status === 'fulfilled'
        ? contactsMaps.value
        : { byRemoteJid: new Map(), byPhone: new Map() },
      messages: messageMaps.status === 'fulfilled'
        ? messageMaps.value
        : { byRemoteJid: new Map(), byPhone: new Map() },
    };

    const normalised: EvolutionChat[] = rawChats
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((c: any) => normalizeChat(c, maps))
      .filter((c): c is EvolutionChat => c !== null);

    const chats = deduplicateChats(normalised);
    return { success: true, data: chats };

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { success: false, error: `Failed to fetch chats: ${message}` };
  }
}

/**
 * Fetch messages for a specific chat.
 * POST /chat/findMessages/{instance}
 */
export async function fetchMessages(
  instanceName: string,
  remoteJid: string,
  limit = 50
): Promise<{
  success: boolean;
  data?: EvolutionMessage[];
  error?: string;
}> {
  try {
    const raw = await evolutionPost<unknown>('chat/findMessages', instanceName, {
      where: { key: { remoteJid } },
      limit,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    function toArr(v: any): EvolutionMessage[] {
      if (Array.isArray(v)) return v;
      if (v && typeof v === 'object') {
        for (const k of ['records', 'messages', 'data', 'items', 'results']) {
          if (v[k] !== undefined) return toArr(v[k]);
        }
      }
      return [];
    }

    const messages = toArr(raw);

    // Deduplicate by (key.id | fromMe) — Evolution API can return the same
    // message twice due to multi-device sync echoes
    const seen = new Map<string, EvolutionMessage>();
    for (const msg of messages) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const m = msg as any;
      const msgKeyId  = m.key?.id ?? m.id ?? '';
      const fromMe    = String(m.key?.fromMe ?? false);
      const dedupeKey = msgKeyId
        ? `${msgKeyId}|${fromMe}`
        : `ts:${m.messageTimestamp}|${fromMe}`;

      const existing = seen.get(dedupeKey);
      if (!existing) {
        seen.set(dedupeKey, msg);
      } else {
        const ta = Number(existing.messageTimestamp ?? 0);
        const tb = Number(m.messageTimestamp ?? 0);
        if (tb > ta) seen.set(dedupeKey, msg);
      }
    }

    const deduped = Array.from(seen.values()).sort(
      (a, b) => Number(a.messageTimestamp ?? 0) - Number(b.messageTimestamp ?? 0)
    );

    return { success: true, data: deduped };

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { success: false, error: `Failed to fetch messages: ${message}` };
  }
}

/**
 * Mark a specific message as read.
 * POST /chat/markMessageAsRead/{instance}
 */
export async function markMessageAsRead(
  instanceName: string,
  remoteJid: string,
  messageId: string,
  fromMe: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    const url = `${process.env.EVOLUTION_API_URL}/chat/markMessageAsRead/${instancePath(instanceName)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ readMessages: [{ remoteJid, fromMe, id: messageId }] }),
    });
    if (!response.ok) {
      const r = await response.json().catch(() => ({}));
      return {
        success: false,
        error: `Evolution API error: ${response.status} — ${JSON.stringify(r)}`,
      };
    }
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { success: false, error: `Failed to mark as read: ${message}` };
  }
}

/**
 * Send a text reply to a chat.
 * POST /message/sendText/{instance}
 */
export async function sendChatReply(
  instanceName: string,
  remoteJid: string,
  text: string
): Promise<{ success: boolean; response?: unknown; error?: string }> {
  try {
    const url = `${process.env.EVOLUTION_API_URL}/message/sendText/${instancePath(instanceName)}`;

    // Evolution sendText needs just the number (without @suffix) for DMs,
    // or the full @g.us JID for groups.
    const number = remoteJid.endsWith('@g.us')
      ? remoteJid
      : remoteJid.replace(/@s\.whatsapp\.net$/, '').replace(/@lid$/, '');

    const response = await fetch(url, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ number, text }),
    });

    const data = await response.json();

    if (!response.ok) {
      return {
        success: false,
        error: `Evolution API error: ${response.status} — ${JSON.stringify(data)}`,
        response: data,
      };
    }

    return { success: true, response: data };

  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return { success: false, error: `Failed to send reply: ${message}` };
  }
}
