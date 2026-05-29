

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
    participant?: string;
  };
  pushName?: string | null;
  message?: {
    conversation?: string;
    extendedTextMessage?: { text?: string };
    imageMessage?: { caption?: string; url?: string; mimetype?: string };
    videoMessage?: { caption?: string; url?: string; mimetype?: string };
    documentMessage?: { title?: string; fileName?: string; mimetype?: string };
    audioMessage?: Record<string, unknown>;
    stickerMessage?: { url?: string; mimetype?: string };
    reactionMessage?: { text?: string; key?: { id: string; fromMe: boolean; remoteJid: string } };
    locationMessage?: {
      degreesLatitude?: number;
      degreesLongitude?: number;
      name?: string;
      address?: string;
    };
    contactMessage?: { displayName?: string; vcard?: string };
    contactsArrayMessage?: { displayName?: string; contacts?: Array<{ vcard?: string }> };
    pollCreationMessage?: {
      name?: string;
      options?: Array<{ optionName?: string }>;
      selectableOptionsCount?: number;
    };
    buttonsMessage?: {
      contentText?: string;
      headerType?: number;
      buttons?: Array<{
        buttonId?: string;
        buttonText?: { displayText?: string };
        type?: number;
      }>;
    };
    listMessage?: {
      title?: string;
      description?: string;
      buttonText?: string;
      listType?: number;
      sections?: Array<{
        title?: string;
        rows?: Array<{ title?: string; description?: string; rowId?: string }>;
      }>;
    };
  };
  messageType?: string;
  messageTimestamp?: number | string;
  status?: string;
  source?: string;
  /** Optimistic-UI: pending messages get a local temp ID */
  _optimistic?: boolean;
  /** Optimistic-UI: failure reason */
  _error?: string;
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

// ──────────────────────────────────────────────────────────────────────────────
// DTOs / Types for new features
// ──────────────────────────────────────────────────────────────────────────────

export type PresenceType = 'composing' | 'recording' | 'paused' | 'available';

export interface MessageKey {
  remoteJid: string;
  fromMe: boolean;
  id: string;
  participant?: string;
}

export interface WhatsAppNumberCheck {
  number: string;
  exists: boolean;
  jid?: string;
  name?: string;
}

export interface ProfilePicResult {
  profilePictureUrl: string | null;
  number: string;
}

export interface MediaBase64Result {
  base64: string;
  mimetype: string;
  fileName?: string;
}

export interface EvolutionContact {
  id: string;
  remoteJid: string;
  pushName?: string;
  name?: string;
  verifiedName?: string;
  profilePictureUrl?: string;
}

// ──────────────────────────────────────────────────────────────────────────────
// DELETE helper
// ──────────────────────────────────────────────────────────────────────────────

async function evolutionDelete<T>(path: string, instanceName: string, body: unknown): Promise<T> {
  const url = `${process.env.EVOLUTION_API_URL}/${path}/${instancePath(instanceName)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: headers(),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Evolution API DELETE ${path} → ${res.status}: ${text.slice(0, 200)}`);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

// ──────────────────────────────────────────────────────────────────────────────
// Archive Chat
// ──────────────────────────────────────────────────────────────────────────────

export async function archiveChat(
  instanceName: string,
  remoteJid: string,
  lastMessageKey: MessageKey,
  archive: boolean
): Promise<{ success: boolean; error?: string }> {
  try {
    console.log(`[Evolution] archiveChat: ${remoteJid} archive=${archive}`);
    await evolutionPost<unknown>('chat/archiveChat', instanceName, {
      lastMessage: { key: lastMessageKey },
      chat: remoteJid,
      archive,
    });
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] archiveChat failed for ${remoteJid}:`, message);
    return { success: false, error: `Failed to archive chat: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Check WhatsApp Numbers
// ──────────────────────────────────────────────────────────────────────────────

export async function checkIsWhatsApp(
  instanceName: string,
  numbers: string[]
): Promise<{ success: boolean; data?: WhatsAppNumberCheck[]; error?: string }> {
  try {
    console.log(`[Evolution] checkIsWhatsApp: ${numbers.length} numbers`);
    const raw = await evolutionPost<unknown>('chat/whatsappNumbers', instanceName, { numbers });
    const arr: WhatsAppNumberCheck[] = Array.isArray(raw)
      ? raw
      : ((raw as Record<string, unknown>)?.data as WhatsAppNumberCheck[]) ?? [];
    return { success: true, data: arr };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] checkIsWhatsApp failed:`, message);
    return { success: false, error: `Failed to check WhatsApp numbers: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Delete Message For Everyone
// ──────────────────────────────────────────────────────────────────────────────

export async function deleteMessageForEveryone(
  instanceName: string,
  messageId: string,
  remoteJid: string,
  fromMe: boolean,
  participant?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    console.log(`[Evolution] deleteMessageForEveryone: msgId=${messageId} remoteJid=${remoteJid}`);
    const body: Record<string, unknown> = { id: messageId, remoteJid, fromMe };
    if (participant) body.participant = participant;
    await evolutionDelete<unknown>('chat/deleteMessageForEveryone', instanceName, body);
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] deleteMessageForEveryone failed for msgId=${messageId}:`, message);
    return { success: false, error: `Failed to delete message: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Fetch Profile Picture URL
// ──────────────────────────────────────────────────────────────────────────────

export async function fetchProfilePictureUrl(
  instanceName: string,
  number: string
): Promise<{ success: boolean; data?: ProfilePicResult; error?: string }> {
  try {
    console.log(`[Evolution] fetchProfilePictureUrl: number=${number}`);
    const raw = await evolutionPost<unknown>('chat/fetchProfilePictureUrl', instanceName, { number });
    return { success: true, data: raw as ProfilePicResult };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (message.includes('404') || message.toLowerCase().includes('not found')) {
      return { success: true, data: { profilePictureUrl: null, number } };
    }
    console.error(`[Evolution] fetchProfilePictureUrl failed for number=${number}:`, message);
    return { success: false, error: `Failed to fetch profile picture: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Find Contacts (searchable)
// ──────────────────────────────────────────────────────────────────────────────

export async function findContactsRaw(
  instanceName: string,
  where?: { id?: string }
): Promise<{ success: boolean; data?: EvolutionContact[]; error?: string }> {
  try {
    console.log(`[Evolution] findContacts where=${JSON.stringify(where ?? {})}`);
    const raw = await evolutionPost<unknown>('chat/findContacts', instanceName, where ? { where } : {});
    const arr: EvolutionContact[] = Array.isArray(raw)
      ? raw
      : ((raw as Record<string, unknown>)?.data as EvolutionContact[]) ?? [];
    return { success: true, data: arr };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] findContacts failed:`, message);
    return { success: false, error: `Failed to find contacts: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Find Messages (paginated)
// ──────────────────────────────────────────────────────────────────────────────

export async function findMessagesRaw(
  instanceName: string,
  where: Record<string, unknown>,
  page = 1,
  offset = 20
): Promise<{ success: boolean; data?: EvolutionMessage[]; error?: string }> {
  try {
    console.log(`[Evolution] findMessages page=${page} offset=${offset}`);
    const raw = await evolutionPost<unknown>('chat/findMessages', instanceName, { where, page, offset });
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
    return { success: true, data: toArr(raw) };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] findMessages failed:`, message);
    return { success: false, error: `Failed to find messages: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Get Base64 From Media Message
// ──────────────────────────────────────────────────────────────────────────────

const BASE64_MAX_BYTES = 10 * 1024 * 1024;

export async function getBase64FromMedia(
  instanceName: string,
  messageKey: { id: string },
  convertToMp4 = false
): Promise<{ success: boolean; data?: MediaBase64Result; error?: string }> {
  try {
    console.log(`[Evolution] getBase64FromMedia: msgId=${messageKey.id}`);
    const raw = await evolutionPost<unknown>('chat/getBase64FromMediaMessage', instanceName, {
      message: { key: messageKey },
      convertToMp4,
    });
    const result = raw as MediaBase64Result;
    const estimatedBytes = (result.base64?.length ?? 0) * 0.75;
    if (estimatedBytes > BASE64_MAX_BYTES) {
      return { success: false, error: `Media file too large (>10MB). Download directly instead.` };
    }
    return { success: true, data: result };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] getBase64FromMedia failed for msgId=${messageKey.id}:`, message);
    return { success: false, error: `Failed to get media: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Mark Chat As Unread
// ──────────────────────────────────────────────────────────────────────────────

export async function markChatAsUnread(
  instanceName: string,
  remoteJid: string,
  lastMessageKey: MessageKey
): Promise<{ success: boolean; error?: string }> {
  try {
    console.log(`[Evolution] markChatAsUnread: remoteJid=${remoteJid}`);
    await evolutionPost<unknown>('chat/markChatUnread', instanceName, {
      lastMessage: { key: lastMessageKey },
      chat: remoteJid,
    });
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] markChatAsUnread failed for ${remoteJid}:`, message);
    return { success: false, error: `Failed to mark chat as unread: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Send Presence (Typing Indicator)
// ──────────────────────────────────────────────────────────────────────────────

export async function sendPresence(
  instanceName: string,
  number: string,
  presence: PresenceType,
  delay = 1200
): Promise<{ success: boolean; error?: string }> {
  try {
    console.log(`[Evolution] sendPresence: number=${number} presence=${presence}`);
    await evolutionPost<unknown>('chat/sendPresence', instanceName, { number, presence, delay });
    return { success: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] sendPresence failed for number=${number}:`, message);
    return { success: false, error: `Failed to send presence: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Update Message (Edit)
// ──────────────────────────────────────────────────────────────────────────────

export async function updateMessage(
  instanceName: string,
  remoteJid: string,
  messageKey: MessageKey,
  newText: string
): Promise<{ success: boolean; error?: string }> {
  try {
    console.log(`[Evolution] updateMessage: msgId=${messageKey.id} remoteJid=${remoteJid}`);
    const number = remoteJid.endsWith('@g.us')
      ? remoteJid
      : remoteJid.replace(/@s\.whatsapp\.net$/, '').replace(/@lid$/, '');

    let lastError: string | undefined;
    for (const path of ['chat/updateMessage', 'message/updateMessage']) {
      try {
        await evolutionPost<unknown>(path, instanceName, { number, key: messageKey, text: newText });
        return { success: true };
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        console.warn(`[Evolution] updateMessage via ${path} failed, trying fallback:`, lastError);
      }
    }
    return { success: false, error: `Failed to update message: ${lastError}` };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Evolution] updateMessage failed for msgId=${messageKey.id}:`, message);
    return { success: false, error: `Failed to update message: ${message}` };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Message Payload Types — Discriminated Union
// All message types share a `messageType` discriminant for type-safe dispatch.
// ──────────────────────────────────────────────────────────────────────────────

/** Common fields shared by most outgoing message payloads */
interface BasePayload {
  /** WhatsApp remoteJid — used server-side to derive `number` field */
  remoteJid: string;
  /** Optional delay in ms before Evolution API sends (anti-spam) */
  delay?: number;
  /** Optional quoted message to reply to */
  quoted?: {
    key: { id: string; remoteJid?: string; fromMe?: boolean };
    message?: { conversation?: string };
  };
}

export interface TextPayload extends BasePayload {
  messageType: 'text';
  text: string;
  linkPreview?: boolean;
  mentionsEveryOne?: boolean;
  mentioned?: string[];
}

export interface AudioPayload extends BasePayload {
  messageType: 'audio';
  /** Public URL or base64 data URI of the audio file */
  audio: string;
  /** Whether Evolution should transcode to OGG/OPUS (required for voice notes) */
  encoding?: boolean;
}

export interface MediaPayload extends BasePayload {
  messageType: 'media';
  mediatype: 'image' | 'video' | 'document';
  mimetype: string;
  /** Public URL or base64 data URI */
  media: string;
  caption?: string;
  fileName?: string;
  mentionsEveryOne?: boolean;
  mentioned?: string[];
}

export interface ButtonItem {
  type: 'reply' | 'copy' | 'url' | 'call' | 'pix';
  displayText: string;
  id?: string;
  copyCode?: string;
  url?: string;
  phoneNumber?: string;
  currency?: string;
  name?: string;
  keyType?: 'phone' | 'email' | 'cpf' | 'cnpj' | 'random';
  key?: string;
}

export interface ButtonsPayload extends BasePayload {
  messageType: 'buttons';
  title: string;
  description: string;
  footer?: string;
  buttons: ButtonItem[];
}

export interface ListRow {
  title: string;
  description?: string;
  rowId: string;
}

export interface ListSection {
  title: string;
  rows: ListRow[];
}

export interface ListPayload extends BasePayload {
  messageType: 'list';
  title: string;
  description: string;
  buttonText: string;
  footerText?: string;
  sections: ListSection[];
}

export interface PollPayload extends BasePayload {
  messageType: 'poll';
  name: string;
  /** Number of choices the user can select (1 = single choice) */
  selectableCount: number;
  values: string[];
}

export interface ReactionPayload {
  messageType: 'reaction';
  /** The key of the message to react to */
  key: {
    remoteJid: string;
    fromMe: boolean;
    id: string;
  };
  /** Emoji string. Empty string removes the reaction. */
  reaction: string;
}

export interface StickerPayload extends BasePayload {
  messageType: 'sticker';
  /** Public URL or base64 data URI of the webp sticker */
  sticker: string;
}

export interface LocationPayload extends BasePayload {
  messageType: 'location';
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

export interface ContactItem {
  fullName: string;
  wuid: string;
  phoneNumber: string;
  organization?: string;
  email?: string;
  url?: string;
}

export interface ContactPayload extends BasePayload {
  messageType: 'contact';
  contact: ContactItem[];
}

export type StatusType = 'text' | 'image' | 'video' | 'audio';
export type StatusFont = 1 | 2 | 3 | 4 | 5;

export interface StatusPayload {
  messageType: 'status';
  type: StatusType;
  /** Text content (for text type) or media URL (for image/video/audio) */
  content: string;
  /** Background color hex (text type only) */
  backgroundColor?: string;
  /** Font style 1-5 (text type only) */
  font?: StatusFont;
  /** Send to all contacts */
  allContacts: boolean;
  /** JIDs to send status to (when allContacts is false) */
  statusJidList?: string[];
  /** Caption for media statuses */
  caption?: string;
}

/** Full discriminated union of all supported outgoing message payloads */
export type MessagePayload =
  | TextPayload
  | AudioPayload
  | MediaPayload
  | ButtonsPayload
  | ListPayload
  | PollPayload
  | ReactionPayload
  | StickerPayload
  | LocationPayload
  | ContactPayload
  | StatusPayload;

// ──────────────────────────────────────────────────────────────────────────────
// Number Normalisation Helper
// Evolution API needs raw digits for DMs, full @g.us JID for groups.
// ──────────────────────────────────────────────────────────────────────────────

function toEvolutionNumber(remoteJid: string): string {
  return remoteJid.endsWith('@g.us')
    ? remoteJid
    : remoteJid.replace(/@s\.whatsapp\.net$/, '').replace(/@lid$/, '');
}

// ──────────────────────────────────────────────────────────────────────────────
// Typed Message Service Functions
// All follow the same pattern: evolutionPost(endpoint, instanceName, body)
// Returns { success, response?, error? } — never throws.
// ──────────────────────────────────────────────────────────────────────────────

type SendResult = { success: boolean; response?: unknown; error?: string };

export async function sendTextMessage(
  instanceName: string,
  payload: Omit<TextPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, text, delay, quoted, linkPreview, mentionsEveryOne, mentioned } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendText: ${number}`);
    const response = await evolutionPost<unknown>('message/sendText', instanceName, {
      number, text, delay, quoted, linkPreview, mentionsEveryOne, mentioned,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendText failed:', message);
    return { success: false, error: message };
  }
}

export async function sendAudioMessage(
  instanceName: string,
  payload: Omit<AudioPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, audio, delay, quoted, encoding = true } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendAudio: ${number}`);
    const response = await evolutionPost<unknown>('message/sendWhatsAppAudio', instanceName, {
      number, audio, delay, quoted, encoding,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendAudio failed:', message);
    return { success: false, error: message };
  }
}

export async function sendMediaMessage(
  instanceName: string,
  payload: Omit<MediaPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, mediatype, mimetype, media, caption, fileName, delay, quoted, mentionsEveryOne, mentioned } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendMedia: ${number} type=${mediatype}`);
    const response = await evolutionPost<unknown>('message/sendMedia', instanceName, {
      number, mediatype, mimetype, media, caption, fileName, delay, quoted, mentionsEveryOne, mentioned,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendMedia failed:', message);
    return { success: false, error: message };
  }
}

export async function sendButtonsMessage(
  instanceName: string,
  payload: Omit<ButtonsPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, title, description, footer, buttons, delay, quoted } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendButtons: ${number} buttons=${buttons.length}`);
    const response = await evolutionPost<unknown>('message/sendButtons', instanceName, {
      number, title, description, footer, buttons, delay, quoted,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendButtons failed:', message);
    return { success: false, error: message };
  }
}

export async function sendListMessage(
  instanceName: string,
  payload: Omit<ListPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, title, description, buttonText, footerText, sections, delay, quoted } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendList: ${number} sections=${sections.length}`);
    const response = await evolutionPost<unknown>('message/sendList', instanceName, {
      number, title, description, buttonText, footerText, sections, delay, quoted,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendList failed:', message);
    return { success: false, error: message };
  }
}

export async function sendPollMessage(
  instanceName: string,
  payload: Omit<PollPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, name, selectableCount, values, delay, quoted } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendPoll: ${number} options=${values.length}`);
    const response = await evolutionPost<unknown>('message/sendPoll', instanceName, {
      number, name, selectableCount, values, delay, quoted,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendPoll failed:', message);
    return { success: false, error: message };
  }
}

export async function sendReactionMessage(
  instanceName: string,
  payload: Omit<ReactionPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { key, reaction } = payload;
    console.log(`[Evolution] sendReaction: msgId=${key.id} emoji=${reaction || '(remove)'}`);
    const response = await evolutionPost<unknown>('message/sendReaction', instanceName, { key, reaction });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendReaction failed:', message);
    return { success: false, error: message };
  }
}

export async function sendStickerMessage(
  instanceName: string,
  payload: Omit<StickerPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, sticker, delay, quoted } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendSticker: ${number}`);
    const response = await evolutionPost<unknown>('message/sendSticker', instanceName, {
      number, sticker, delay, quoted,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendSticker failed:', message);
    return { success: false, error: message };
  }
}

export async function sendLocationMessage(
  instanceName: string,
  payload: Omit<LocationPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, name, address, latitude, longitude, delay, quoted } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendLocation: ${number} lat=${latitude} lng=${longitude}`);
    const response = await evolutionPost<unknown>('message/sendLocation', instanceName, {
      number, name, address, latitude, longitude, delay, quoted,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendLocation failed:', message);
    return { success: false, error: message };
  }
}

export async function sendContactMessage(
  instanceName: string,
  payload: Omit<ContactPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { remoteJid, contact, delay, quoted } = payload;
    const number = toEvolutionNumber(remoteJid);
    console.log(`[Evolution] sendContact: ${number} contacts=${contact.length}`);
    const response = await evolutionPost<unknown>('message/sendContact', instanceName, {
      number, contact, delay, quoted,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendContact failed:', message);
    return { success: false, error: message };
  }
}

export async function sendStatusMessage(
  instanceName: string,
  payload: Omit<StatusPayload, 'messageType'>
): Promise<SendResult> {
  try {
    const { type, content, backgroundColor, font, allContacts, statusJidList, caption } = payload;
    console.log(`[Evolution] sendStatus: type=${type} allContacts=${allContacts}`);
    const response = await evolutionPost<unknown>('message/sendStatus', instanceName, {
      type, content, backgroundColor, font, allContacts, statusJidList, caption,
    });
    return { success: true, response };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Evolution] sendStatus failed:', message);
    return { success: false, error: message };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Unified Message Dispatcher
// Routes any MessagePayload to the correct service function.
// ──────────────────────────────────────────────────────────────────────────────

export async function dispatchMessage(
  instanceName: string,
  payload: MessagePayload
): Promise<SendResult> {
  switch (payload.messageType) {
    case 'text':     return sendTextMessage(instanceName, payload);
    case 'audio':    return sendAudioMessage(instanceName, payload);
    case 'media':    return sendMediaMessage(instanceName, payload);
    case 'buttons':  return sendButtonsMessage(instanceName, payload);
    case 'list':     return sendListMessage(instanceName, payload);
    case 'poll':     return sendPollMessage(instanceName, payload);
    case 'reaction': return sendReactionMessage(instanceName, payload);
    case 'sticker':  return sendStickerMessage(instanceName, payload);
    case 'location': return sendLocationMessage(instanceName, payload);
    case 'contact':  return sendContactMessage(instanceName, payload);
    case 'status':   return sendStatusMessage(instanceName, payload);
    default: {
      // exhaustive check
      const _never: never = payload;
      return { success: false, error: `Unknown messageType: ${(_never as MessagePayload).messageType}` };
    }
  }
}
