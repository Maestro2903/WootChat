"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import {
  getChats,
  getChatMessages,
  markChatRead,
  sendChatMessage,
  sendMessage,
  archiveChat,
  markChatUnread,
  fetchProfilePic,
  sendPresenceUpdate,
  deleteMessageEveryone,
  editMessage,
  getMediaBase64,
  searchContacts,
  checkWhatsAppNumbers,
  searchMessages,
  type EvolutionChat,
  type EvolutionMessage,
  type PresenceType,
  type MessageKey,
  type EvolutionContact,
  type WhatsAppNumberCheck,
  type MediaBase64Result,
  type MessagePayload,
} from "@/lib/api";
import { MessageComposer, ReactionPicker } from "@/components/MessageComposer";
import { getBrowserClient } from "@/utils/supabase/browser-singleton";
import {
  Search,
  Smartphone,
  MessageCircle,
  RefreshCw,
  Send,
  Phone,
  Loader2,
  Inbox,
  WifiOff,
  Users,
  ImageIcon,
  FileText,
  Mic,
  CheckCheck,
  Check,
  Circle,
  Archive,
  ArchiveX,
  MoreVertical,
  Pencil,
  Trash2,
  MailOpen,
  MailX,
  Download,
  X,
  UserCheck,
  UserX,
  Keyboard,
  ChevronLeft,
  AlertTriangle,
  MapPin,
  User,
  BarChart3,
  AlignJustify,
  Rows3,
  SmilePlus,
  AlertCircle,
  Video,
  Moon,
  Sun,
  Clock,
  MessageSquare,
  Reply,
  ZoomIn,
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

// ──────────────────────────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────────────────────────

const PLACEHOLDER_NAMES = new Set(['você', 'voce', 'você', 'you']);
const CHATS_POLL_MS = 60000;  // increased from 30s
const MSGS_POLL_MS = 60000;   // increased from 30s

// ──────────────────────────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────────────────────────

type ChatTab = "all" | "direct" | "groups" | "archived";

interface ChatState {
  archived: Set<string>;        // remoteJids that are archived (optimistic)
  profilePics: Map<string, string | null>;  // jid → url (null = no pic)
  profilePicLoading: Set<string>;
}

interface EditingState {
  msgId: string;
  remoteJid: string;
  originalText: string;
  currentText: string;
}

// ──────────────────────────────────────────────────────────────────────────────
// Pure utility helpers
// ──────────────────────────────────────────────────────────────────────────────

function toMs(val?: number | string): number {
  if (!val) return 0;
  const n = Number(val);
  return n > 1e12 ? n : n * 1000;
}

function formatRelativeTime(ms: number): string {
  if (!ms) return "";
  const diff = Date.now() - ms;
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days  = Math.floor(hours / 24);
  if (mins < 1)   return "just now";
  if (mins < 60)  return `${mins}m`;
  if (hours < 24) return `${hours}h`;
  if (days === 1) return "Yesterday";
  if (days < 7)   return new Intl.DateTimeFormat("en", { weekday: "short" }).format(ms);
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(ms);
}

function formatMessageTime(ms: number): string {
  if (!ms) return "";
  return new Intl.DateTimeFormat("en", {
    hour: "numeric", minute: "2-digit", hour12: true,
  }).format(ms);
}

function formatDateSeparator(ms: number): string {
  if (!ms) return "Unknown";
  const d         = new Date(ms);
  const today     = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === today.toDateString())     return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat("en", {
    weekday: "long", month: "long", day: "numeric",
  }).format(d);
}

function stringToHsl(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
  return `hsl(${Math.abs(hash) % 360}, 50%, 42%)`;
}

function getInitials(name: string): string {
  const safe  = name?.trim() || "?";
  const parts = safe.split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return safe.slice(0, 2).toUpperCase();
}

function safeName(name: string): string {
  if (!name?.trim()) return "";
  if (PLACEHOLDER_NAMES.has(name.trim().toLowerCase())) return "";
  return name;
}

function extractMessageText(msg: EvolutionMessage): string {
  const m = msg.message;
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.title ||
    (m.audioMessage        ? "🎵 Audio message"                       : "") ||
    (m.stickerMessage      ? "🙂 Sticker"                             : "") ||
    (m.reactionMessage?.text ? `Reacted: ${m.reactionMessage.text}`  : "") ||
    (m.pollCreationMessage ? `📊 ${m.pollCreationMessage.name ?? 'Poll'}` : "") ||
    (m.locationMessage     ? `📍 ${m.locationMessage.name ?? 'Location'}`  : "") ||
    (m.contactMessage      ? `👤 ${m.contactMessage.displayName ?? 'Contact'}` : "") ||
    (m.contactsArrayMessage ? `👤 ${m.contactsArrayMessage.displayName ?? 'Contacts'}` : "") ||
    (m.buttonsMessage      ? `🔘 ${m.buttonsMessage.contentText ?? 'Buttons message'}` : "") ||
    (m.listMessage         ? `📋 ${m.listMessage.title ?? 'List message'}`          : "") ||
    ""
  );
}

function getMsgType(msg: EvolutionMessage) {
  const mt = msg.messageType?.toLowerCase();
  if (mt === 'pollcreationmessage' || mt === 'pollcreation') return "poll";
  if (mt === 'locationmessage')   return "location";
  if (mt === 'contactmessage' || mt === 'contactsarraymessage') return "contact";
  if (mt === 'buttonsmessage')    return "buttons";
  if (mt === 'listmessage')       return "list";
  if (mt === 'videomessage')      return "video";
  const m = msg.message;
  if (!m)                        return "other";
  if (m.conversation || m.extendedTextMessage) return "text";
  if (m.imageMessage)            return "image";
  if (m.videoMessage)            return "video";
  if (m.audioMessage)            return "audio";
  if (m.documentMessage)         return "document";
  if (m.stickerMessage)          return "sticker";
  if (m.reactionMessage)         return "reaction";
  if (m.pollCreationMessage)     return "poll";
  if (m.locationMessage)         return "location";
  if (m.contactMessage || m.contactsArrayMessage) return "contact";
  if (m.buttonsMessage)          return "buttons";
  if (m.listMessage)             return "list";
  return "other";
}

function isMediaMessage(msg: EvolutionMessage): boolean {
  const t = getMsgType(msg);
  return t === "image" || t === "video" || t === "audio" || t === "document";
}

/**
 * Build an optimistic EvolutionMessage.message shape from a sent payload.
 * Used to render an instant bubble while the API call is in-flight.
 */
function buildOptimisticMessage(payload: MessagePayload): EvolutionMessage["message"] {
  switch (payload.messageType) {
    case "text":
      return { conversation: payload.text };
    case "audio":
      return { audioMessage: {} };
    case "media":
      return {
        ...(payload.mediatype === "image"  ? { imageMessage: { caption: payload.caption, mimetype: payload.mimetype } } : {}),
        ...(payload.mediatype === "video"  ? { videoMessage: { caption: payload.caption, mimetype: payload.mimetype } } : {}),
        ...(payload.mediatype === "document" ? { documentMessage: { title: payload.fileName, fileName: payload.fileName, mimetype: payload.mimetype } } : {}),
      };
    case "poll":
      return {
        pollCreationMessage: {
          name: payload.name,
          options: payload.values.map(v => ({ optionName: v })),
          selectableOptionsCount: payload.selectableCount,
        },
      };
    case "buttons":
      return {
        buttonsMessage: {
          contentText: payload.description,
          buttons: payload.buttons.map((b, i) => ({
            buttonId: b.id ?? `btn_${i}`,
            buttonText: { displayText: b.displayText },
          })),
        },
      };
    case "list":
      return {
        listMessage: {
          title: payload.title,
          description: payload.description,
          buttonText: payload.buttonText,
          sections: payload.sections,
        },
      };
    case "location":
      return {
        locationMessage: {
          degreesLatitude: payload.latitude,
          degreesLongitude: payload.longitude,
          name: payload.name,
          address: payload.address,
        },
      };
    case "contact":
      return {
        contactMessage: {
          displayName: payload.contact[0]?.fullName ?? "Contact",
        },
      };
    case "sticker":
      return { stickerMessage: {} };
    case "reaction":
      return { reactionMessage: { text: payload.reaction, key: payload.key } };
    case "status":
      return { conversation: payload.content };
    default:
      return {};
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Avatar
// ──────────────────────────────────────────────────────────────────────────────

function Avatar({
  name,
  size = 36,
  picUrl,
}: {
  name: string;
  size?: number;
  picUrl?: string | null;
}) {
  const safe = name?.trim() || "?";
  if (picUrl) {
    return (
      <img
        src={picUrl}
        alt={name}
        className="rounded-full flex-shrink-0 object-cover"
        style={{ width: size, height: size }}
        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
      />
    );
  }
  return (
    <div
      className="rounded-full flex items-center justify-center flex-shrink-0 font-semibold text-white select-none"
      style={{ width: size, height: size, background: stringToHsl(safe), fontSize: size * 0.38 }}
      aria-hidden="true"
    >
      {getInitials(safe)}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Skeletons / Empty States
// ──────────────────────────────────────────────────────────────────────────────

function ChatListSkeleton() {
  return (
    <div className="flex flex-col">
      {Array.from({ length: 7 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--chat-sidebar-border)]">
          <div className="skeleton w-11 h-11 rounded-full flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="flex justify-between">
              <div className="skeleton h-3.5 w-28 rounded" />
              <div className="skeleton h-3 w-8 rounded" />
            </div>
            <div className="skeleton h-3 w-44 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

function MessageSkeleton() {
  return (
    <div className="flex flex-col gap-4 p-6">
      {[false, true, false, false, true].map((fromMe, i) => (
        <div key={i} className={`flex ${fromMe ? "justify-end" : "justify-start"}`}>
          <div
            className="skeleton rounded-2xl"
            style={{ width: `${140 + (i * 43) % 100}px`, height: "40px" }}
          />
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: React.ElementType;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-8">
      <div className="w-16 h-16 rounded-2xl bg-[var(--muted)] flex items-center justify-center">
        <Icon size={28} className="text-[var(--muted-foreground)]" strokeWidth={1.5} />
      </div>
      <div>
        <p className="text-[15px] font-semibold text-[var(--foreground)]">{title}</p>
        {subtitle && (
          <p className="text-sm text-[var(--muted-foreground)] mt-1 max-w-xs">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Toast Notification (minimal, no library dependency)
// ──────────────────────────────────────────────────────────────────────────────

interface ToastMessage { id: number; text: string; type: 'success' | 'error' | 'info'; }
let toastCounter = 0;

function ToastContainer({ toasts, onRemove }: { toasts: ToastMessage[]; onRemove: (id: number) => void }) {
  return (
    <div className="fixed bottom-6 right-6 flex flex-col gap-2 z-50 pointer-events-none">
      {toasts.map(t => (
        <div
          key={t.id}
          className={cn(
            "pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg text-[13px] font-medium",
            "animate-fade-in max-w-xs",
            t.type === 'success' && "bg-[#16a34a] text-white",
            t.type === 'error'   && "bg-[#dc2626] text-white",
            t.type === 'info'    && "bg-[#2563eb] text-white",
          )}
        >
          <span className="flex-1">{t.text}</span>
          <button onClick={() => onRemove(t.id)} className="opacity-70 hover:opacity-100 flex-shrink-0">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Profile Picture Modal
// ──────────────────────────────────────────────────────────────────────────────

function ProfilePicModal({
  name,
  picUrl,
  onClose,
}: {
  name: string;
  picUrl: string | null;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="relative bg-white rounded-2xl shadow-2xl p-6 flex flex-col items-center gap-4 max-w-sm w-full mx-4"
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[var(--muted)] flex items-center justify-center hover:bg-[var(--border)] transition-colors"
          aria-label="Close"
        >
          <X size={16} />
        </button>
        {picUrl ? (
          <img
            src={picUrl}
            alt={name}
            className="w-48 h-48 rounded-full object-cover shadow-md"
          />
        ) : (
          <div
            className="w-48 h-48 rounded-full flex items-center justify-center text-white text-5xl font-bold shadow-md"
            style={{ background: stringToHsl(name) }}
          >
            {getInitials(name)}
          </div>
        )}
        <p className="text-[15px] font-semibold text-center text-[var(--foreground)]">{name}</p>
        {picUrl && (
          <a
            href={picUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[13px] text-[var(--primary)] hover:underline flex items-center gap-1"
          >
            <Download size={13} /> Open full size
          </a>
        )}
        {!picUrl && (
          <p className="text-[13px] text-[var(--muted-foreground)]">No profile picture available</p>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Delete Confirm Modal
// ──────────────────────────────────────────────────────────────────────────────

function DeleteConfirmModal({
  onConfirm,
  onCancel,
  loading,
}: {
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full mx-4 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle size={20} className="text-red-600" />
          </div>
          <div>
            <p className="font-semibold text-[var(--foreground)]">Delete for everyone?</p>
            <p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">
              This message will be deleted for all participants.
            </p>
          </div>
        </div>
        <div className="flex gap-2 justify-end">
          <Button variant="outline" size="sm" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button variant="destructive" size="sm" onClick={onConfirm} disabled={loading}>
            {loading ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Trash2 size={14} className="mr-1.5" />}
            Delete
          </Button>
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Presence Selector Menu
// ──────────────────────────────────────────────────────────────────────────────

function PresenceMenu({
  onSelect,
  onClose,
  loading,
}: {
  onSelect: (p: PresenceType) => void;
  onClose: () => void;
  loading: boolean;
}) {
  const options: { value: PresenceType; label: string; icon: React.ElementType }[] = [
    { value: 'composing', label: 'Typing…',    icon: Keyboard },
    { value: 'recording', label: 'Recording…', icon: Mic },
    { value: 'paused',    label: 'Paused',      icon: Circle },
    { value: 'available', label: 'Available',   icon: Check },
  ];

  return (
    <div className="absolute right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-[var(--border)] py-1.5 z-30 w-44 animate-fade-in">
      <p className="text-[11px] font-semibold text-[var(--muted-foreground)] px-3 pb-1.5">Send presence</p>
      {options.map(opt => (
        <button
          key={opt.value}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors"
          onClick={() => { onSelect(opt.value); onClose(); }}
          disabled={loading}
        >
          <opt.icon size={14} className="text-[var(--muted-foreground)]" />
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Contact Search Modal
// ──────────────────────────────────────────────────────────────────────────────

function ContactSearchModal({
  onClose,
  onCheckWhatsApp,
}: {
  onClose: () => void;
  onCheckWhatsApp: (numbers: string[]) => void;
}) {
  const [query, setQuery]           = useState("");
  const [contacts, setContacts]     = useState<EvolutionContact[]>([]);
  const [loading, setLoading]       = useState(false);
  const [selected, setSelected]     = useState<Set<string>>(new Set());
  const [checks, setChecks]         = useState<WhatsAppNumberCheck[]>([]);
  const [checking, setChecking]     = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const doSearch = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await searchContacts(q || undefined);
      setContacts(res.data);
    } catch {
      setContacts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => doSearch(query), 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query, doSearch]);

  useEffect(() => { doSearch(""); }, [doSearch]);

  const toggleSelect = (jid: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(jid) ? next.delete(jid) : next.add(jid);
      return next;
    });
  };

  const handleCheckWhatsApp = async () => {
    const numbers = [...selected].map(jid => jid.replace(/@s\.whatsapp\.net$/, '').replace(/@lid$/, ''));
    setChecking(true);
    try {
      const res = await checkWhatsAppNumbers(numbers);
      setChecks(res.data);
    } catch {
      // ignore
    } finally {
      setChecking(false);
    }
  };

  const checkMap = new Map(checks.map(c => [c.number, c]));

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--border)]">
          <Users size={18} className="text-[var(--primary)]" />
          <h2 className="text-[15px] font-semibold flex-1">Contact Search</h2>
          <button onClick={onClose} className="w-7 h-7 rounded-full hover:bg-[var(--muted)] flex items-center justify-center">
            <X size={15} />
          </button>
        </div>

        {/* Search bar */}
        <div className="px-4 pt-4 pb-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
            <Input
              id="contact-search-input"
              placeholder="Search name or phone…"
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="pl-9 h-9 text-[13px]"
              autoFocus
            />
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-1">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={20} className="animate-spin text-[var(--muted-foreground)]" />
            </div>
          ) : contacts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-[var(--muted-foreground)]">
              <Users size={24} strokeWidth={1.5} className="mb-2" />
              <p className="text-[13px]">{query ? 'No contacts found' : 'No contacts stored'}</p>
            </div>
          ) : (
            contacts.map(contact => {
              const jid = contact.remoteJid;
              const name = contact.name ?? contact.pushName ?? contact.verifiedName ?? jid;
              const phone = jid.replace(/@s\.whatsapp\.net$/, '');
              const isSelected = selected.has(jid);
              const check = checkMap.get(phone);

              return (
                <button
                  key={jid}
                  onClick={() => toggleSelect(jid)}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors",
                    isSelected
                      ? "bg-[var(--primary)]/10 ring-1 ring-inset ring-[var(--primary)]/20"
                      : "hover:bg-[var(--muted)]"
                  )}
                >
                  <Avatar name={name} size={34} />
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium truncate">{name}</p>
                    <p className="text-[11px] text-[var(--muted-foreground)]">+{phone}</p>
                  </div>
                  {check && (
                    check.exists
                      ? <UserCheck size={15} className="text-green-500 flex-shrink-0" />
                      : <UserX size={15} className="text-red-400 flex-shrink-0" />
                  )}
                  {isSelected && !check && (
                    <div className="w-4 h-4 rounded-full bg-[var(--primary)] flex-shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--border)] flex gap-2 justify-between items-center">
          <p className="text-[12px] text-[var(--muted-foreground)]">
            {selected.size > 0 ? `${selected.size} selected` : `${contacts.length} contacts`}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCheckWhatsApp}
              disabled={selected.size === 0 || checking}
            >
              {checking ? <Loader2 size={13} className="animate-spin mr-1" /> : <UserCheck size={13} className="mr-1" />}
              Check WhatsApp
            </Button>
            <Button size="sm" onClick={onClose}>Done</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Message Search Panel
// ──────────────────────────────────────────────────────────────────────────────

function MessageSearchPanel({
  remoteJid,
  onClose,
  onJumpTo,
}: {
  remoteJid: string;
  onClose: () => void;
  onJumpTo: (msgId: string) => void;
}) {
  const [query, setQuery]       = useState("");
  const [results, setResults]   = useState<EvolutionMessage[]>([]);
  const [loading, setLoading]   = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const doSearch = useCallback(async (q: string) => {
    if (!q.trim()) { setResults([]); return; }
    setLoading(true);
    try {
      const res = await searchMessages(remoteJid, q);
      setResults(res.data ?? []);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [remoteJid]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => doSearch(query), 400);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query, doSearch]);

  return (
    <div className="flex flex-col h-full border-l border-[var(--border)] bg-white w-72 shrink-0 animate-slide-in">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-3 border-b border-[var(--border)]">
        <button onClick={onClose} className="w-7 h-7 rounded-full hover:bg-[var(--muted)] flex items-center justify-center">
          <ChevronLeft size={15} />
        </button>
        <h3 className="text-[13px] font-semibold flex-1">Search Messages</h3>
      </div>

      {/* Search input */}
      <div className="px-3 py-3">
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <Input
            id="msg-search-input"
            placeholder="Search in this chat…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="pl-8 h-8 text-[12px]"
            autoFocus
          />
        </div>
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 size={16} className="animate-spin text-[var(--muted-foreground)]" />
          </div>
        ) : !query.trim() ? (
          <div className="flex flex-col items-center justify-center py-8 gap-2 text-[var(--muted-foreground)]">
            <Search size={20} strokeWidth={1.5} />
            <p className="text-[12px]">Type to search messages</p>
          </div>
        ) : results.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 gap-2 text-[var(--muted-foreground)]">
            <Search size={20} strokeWidth={1.5} />
            <p className="text-[12px]">No messages found</p>
          </div>
        ) : (
          <div className="space-y-0.5 px-2">
            {results.map((msg, i) => {
              const text = extractMessageText(msg);
              const ts = toMs(msg.messageTimestamp);
              const msgId = msg.key?.id ?? msg.id;
              // Highlight matching text
              const idx = text.toLowerCase().indexOf(query.toLowerCase());
              const highlighted = idx >= 0
                ? <>
                    {text.slice(0, idx)}
                    <mark className="bg-yellow-200 rounded-sm">{text.slice(idx, idx + query.length)}</mark>
                    {text.slice(idx + query.length)}
                  </>
                : text;

              return (
                <button
                  key={`${msgId}-${i}`}
                  className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--muted)] transition-colors"
                  onClick={() => onJumpTo(msgId)}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
                      {msg.key?.fromMe ? 'You' : (msg.pushName || 'Contact')}
                    </span>
                    <span className="text-[10px] text-[var(--muted-foreground)] tabular-nums">
                      {formatMessageTime(ts)}
                    </span>
                  </div>
                  <p className="text-[12px] text-[var(--foreground)] line-clamp-2">{highlighted}</p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Chat list item
// ──────────────────────────────────────────────────────────────────────────────

function ChatListItem({
  chat,
  isActive,
  isArchived,
  onClick,
  profilePicUrl,
}: {
  chat: EvolutionChat;
  isActive: boolean;
  isArchived: boolean;
  onClick: () => void;
  profilePicUrl?: string | null;
}) {
  const name = safeName(chat.displayName) || chat.phoneDisplay || "Unknown Contact";
  const lastMsgTime = formatRelativeTime(chat.lastMessageTimestamp);
  const hasUnread = (chat.unreadCount ?? 0) > 0;

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full flex items-center gap-3 px-4 py-3 text-left transition-all duration-100",
        "border-b border-[var(--chat-sidebar-border)] relative group",
        isActive
          ? "bg-[var(--chat-sidebar-item-active)]"
          : "hover:bg-[var(--chat-sidebar-item-hover)] active:bg-[var(--chat-sidebar-item-active)]"
      )}
      aria-current={isActive ? "true" : undefined}
      aria-label={`Open conversation with ${name}`}
    >
      {/* Active left indicator */}
      {isActive && (
        <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-[var(--primary)] rounded-r-full" />
      )}

      {/* Avatar */}
      <div className="relative flex-shrink-0">
        <Avatar name={name} size={46} picUrl={profilePicUrl} />
        {chat.isGroup && (
          <div className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full bg-[var(--chat-sidebar-bg)] flex items-center justify-center">
            <div className="w-[14px] h-[14px] rounded-full bg-[var(--muted)] flex items-center justify-center">
              <Users size={8} className="text-[var(--muted-foreground)]" />
            </div>
          </div>
        )}
        {isArchived && (
          <div className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full bg-[var(--chat-sidebar-bg)] flex items-center justify-center">
            <div className="w-[14px] h-[14px] rounded-full bg-amber-100 flex items-center justify-center">
              <Archive size={7} className="text-amber-600" />
            </div>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        {/* Row 1: Name + Time */}
        <div className="flex items-baseline justify-between gap-2 mb-0.5">
          <span className={cn(
            "text-[14px] truncate leading-snug",
            hasUnread ? "font-semibold text-[var(--foreground)]" : "font-medium text-[var(--foreground)]"
          )}>
            {name}
          </span>
          <span className={cn(
            "text-[11px] flex-shrink-0 tabular-nums",
            hasUnread ? "text-[var(--online-dot)] font-semibold" : "text-[var(--muted-foreground)]"
          )}>
            {lastMsgTime}
          </span>
        </div>
        {/* Row 2: Last message + Unread badge */}
        <div className="flex items-center justify-between gap-2">
          <span className={cn(
            "text-[13px] truncate leading-snug",
            hasUnread ? "text-[var(--foreground)]" : "text-[var(--muted-foreground)]"
          )}>
            {chat.lastMessageFromMe && (
              <span className="inline-flex items-center mr-0.5 align-middle">
                {/* Small delivery tick for outgoing last message */}
                <Check size={14} className="text-[var(--tick-grey)] inline" />
              </span>
            )}
            {chat.lastMessageText || <span className="italic opacity-60">No messages</span>}
          </span>
          {hasUnread ? (
            <span className="flex-shrink-0 min-w-[20px] h-5 rounded-full bg-[var(--online-dot)] text-white text-[11px] font-bold flex items-center justify-center px-1.5 tabular-nums">
              {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
            </span>
          ) : null}
        </div>
      </div>
    </button>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Message bubble
// ──────────────────────────────────────────────────────────────────────────────

function MessageBubble({
  msg,
  editingId,
  onStartEdit,
  onDeleteMsg,
  onMarkRead,
  onMarkUnread,
  onGetBase64,
  highlightId,
  msgRef,
}: {
  msg: EvolutionMessage;
  editingId: string | null;
  onStartEdit: (msg: EvolutionMessage) => void;
  onDeleteMsg: (msg: EvolutionMessage) => void;
  onMarkRead: (msg: EvolutionMessage) => void;
  onMarkUnread: (msg: EvolutionMessage) => void;
  onGetBase64: (msg: EvolutionMessage) => void;
  highlightId?: string | null;
  msgRef?: (el: HTMLDivElement | null) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const fromMe = msg.key.fromMe;
  const text   = extractMessageText(msg);
  const type   = getMsgType(msg);
  const ts     = toMs(msg.messageTimestamp);
  const msgId  = msg.key?.id ?? msg.id;
  const isHighlighted = highlightId === msgId;
  const isEditing = editingId === msgId;

  // ── Delivery Status Icon ─────────────────────────────────────────────────
  const StatusIcon = () => {
    if (!fromMe) return null;
    const s = (msg.status ?? "").toUpperCase();
    if (msg._error)
      return <X size={14} className="text-red-400" strokeWidth={2.5} />;
    if (s === "READ" || s === "PLAYED")
      return <CheckCheck size={15} style={{ color: 'var(--tick-blue)' }} strokeWidth={2} />;
    if (s === "DELIVERY_ACK" || s === "DELIVERED")
      return <CheckCheck size={15} style={{ color: 'var(--tick-grey)' }} strokeWidth={2} />;
    if (s === "SERVER_ACK" || s === "SENT")
      return <Check size={15} style={{ color: 'var(--tick-grey)' }} strokeWidth={2} />;
    if (s === "PENDING" || msg._optimistic)
      return <Clock size={13} style={{ color: 'var(--bubble-sent-meta)' }} className="animate-pulse" />;
    return null;
  };

  // ── Message Content ──────────────────────────────────────────────────────
  const Content = () => {
    if (type === "image") return (
      <div className="flex flex-col gap-1.5">
        <div className="w-52 h-40 rounded-xl bg-black/10 flex items-center justify-center overflow-hidden">
          <ImageIcon size={28} style={{ color: fromMe ? 'var(--bubble-sent-meta)' : 'var(--muted-foreground)' }} />
        </div>
        {text && <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{text}</p>}
      </div>
    );
    if (type === "video") return (
      <div className="flex flex-col gap-1.5">
        <div className="w-52 h-40 rounded-xl bg-black/15 flex flex-col items-center justify-center gap-2">
          <div className="w-10 h-10 rounded-full bg-black/20 flex items-center justify-center">
            <Video size={18} className="text-white" />
          </div>
        </div>
        {text && <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{text}</p>}
      </div>
    );
    if (type === "document") return (
      <div className="flex items-center gap-3 min-w-[180px] py-0.5">
        <div className={cn(
          "w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0",
          fromMe ? "bg-black/10" : "bg-[var(--primary)]/10"
        )}>
          <FileText size={18} style={{ color: fromMe ? 'var(--bubble-sent-text)' : 'var(--primary)' }} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium truncate">{msg.message?.documentMessage?.fileName || text || "Document"}</p>
          <p className="text-[11px] mt-0.5" style={{ color: fromMe ? 'var(--bubble-sent-meta)' : 'var(--bubble-recv-meta)' }}>Document</p>
        </div>
        <Download size={14} style={{ color: fromMe ? 'var(--bubble-sent-meta)' : 'var(--muted-foreground)' }} />
      </div>
    );
    if (type === "audio") return (
      <div className="flex items-center gap-3 min-w-[180px] py-1">
        <div className={cn(
          "w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0",
          fromMe ? "bg-black/10" : "bg-[var(--muted)]"
        )}>
          <Mic size={15} style={{ color: fromMe ? 'var(--bubble-sent-text)' : 'var(--muted-foreground)' }} />
        </div>
        {/* Waveform placeholder */}
        <div className="flex-1 flex items-end gap-px h-6">
          {[3,5,8,6,4,7,9,5,3,6,4,7,8,5,3].map((h, i) => (
            <div
              key={i}
              className="w-1 rounded-full flex-shrink-0"
              style={{
                height: `${h * 3}px`,
                background: fromMe ? 'rgba(17,27,33,0.35)' : 'var(--muted-foreground)',
                opacity: 0.6,
              }}
            />
          ))}
        </div>
        <span className="text-[11px] flex-shrink-0" style={{ color: fromMe ? 'var(--bubble-sent-meta)' : 'var(--bubble-recv-meta)' }}>0:00</span>
      </div>
    );
    if (type === "sticker") {
      const stickerUrl = msg.message?.stickerMessage?.url;
      return stickerUrl
        ? <img src={stickerUrl} alt="sticker" className="w-28 h-28 object-contain" />
        : <div className="w-12 h-12 flex items-center justify-center"><SmilePlus size={32} className="text-[var(--muted-foreground)]" /></div>;
    }
    if (type === "reaction") return (
      <div className="flex items-center justify-center w-8 h-8">
        <span className="text-2xl leading-none">{msg.message?.reactionMessage?.text ?? "❤️"}</span>
      </div>
    );
    if (type === "poll") {
      const poll = msg.message?.pollCreationMessage;
      const opts = poll?.options ?? [];
      return (
        <div className="flex flex-col gap-2 min-w-[200px]">
          <div className="flex items-center gap-2">
            <BarChart3 size={14} style={{ color: fromMe ? 'var(--bubble-sent-meta)' : 'var(--primary)' }} />
            <p className="text-[14px] font-semibold">{poll?.name ?? "Poll"}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            {opts.slice(0, 5).map((opt, i) => (
              <div
                key={i}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-[13px] border",
                  fromMe
                    ? "border-[rgba(17,27,33,0.15)] bg-[rgba(17,27,33,0.07)]"
                    : "border-[var(--border)] bg-[var(--muted)]"
                )}
              >
                {opt.optionName}
              </div>
            ))}
          </div>
          <p className="text-[11px]" style={{ color: fromMe ? 'var(--bubble-sent-meta)' : 'var(--bubble-recv-meta)' }}>Vote above</p>
        </div>
      );
    }
    if (type === "location") {
      const loc = msg.message?.locationMessage;
      const lat = loc?.degreesLatitude;
      const lng = loc?.degreesLongitude;
      const mapsUrl = lat !== undefined && lng !== undefined
        ? `https://maps.google.com/?q=${lat},${lng}` : null;
      return (
        <a
          href={mapsUrl ?? "#"}
          target="_blank"
          rel="noreferrer"
          className={cn("flex items-start gap-2.5 min-w-[180px]", !mapsUrl && "pointer-events-none")}
        >
          <div className={cn(
            "w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5",
            fromMe ? "bg-black/10" : "bg-red-50"
          )}>
            <MapPin size={16} style={{ color: fromMe ? 'var(--bubble-sent-text)' : '#ef4444' }} />
          </div>
          <div className="flex flex-col">
            <p className="text-[13px] font-medium">{loc?.name || "Location"}</p>
            {loc?.address && <p className="text-[11px] mt-0.5" style={{ color: fromMe ? 'var(--bubble-sent-meta)' : 'var(--bubble-recv-meta)' }}>{loc.address}</p>}
            {mapsUrl && <p className="text-[11px] mt-1 font-medium" style={{ color: fromMe ? 'var(--bubble-sent-text)' : 'var(--primary)' }}>Open in Maps &rarr;</p>}
          </div>
        </a>
      );
    }
    if (type === "contact") {
      const ct = msg.message?.contactMessage;
      return (
        <div className="flex items-center gap-2.5 min-w-[160px]">
          <div className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0",
            fromMe ? "bg-black/10" : "bg-blue-50"
          )}>
            <User size={18} style={{ color: fromMe ? 'var(--bubble-sent-text)' : '#3b82f6' }} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold truncate">{ct?.displayName ?? "Contact"}</p>
            <p className="text-[11px] mt-0.5" style={{ color: fromMe ? 'var(--bubble-sent-meta)' : 'var(--bubble-recv-meta)' }}>WhatsApp Contact</p>
          </div>
        </div>
      );
    }
    if (type === "buttons") {
      const btn = msg.message?.buttonsMessage;
      const buttons = btn?.buttons ?? [];
      return (
        <div className="flex flex-col gap-1.5 min-w-[200px]">
          <p className="text-[14px] font-medium">{btn?.contentText || "Button message"}</p>
          {buttons.slice(0, 5).map((b, i) => (
            <div
              key={i}
              className={cn(
                "px-3 py-1.5 rounded-xl text-center text-[12px] font-medium border",
                fromMe
                  ? "border-white/40 bg-white/10 text-white"
                  : "border-[var(--primary)]/30 bg-[var(--primary)]/5 text-[var(--primary)]"
              )}
            >
              {b.buttonText?.displayText ?? `Button ${i + 1}`}
            </div>
          ))}
        </div>
      );
    }
    if (type === "list") {
      const list = msg.message?.listMessage;
      return (
        <div className="flex flex-col gap-1.5 min-w-[180px]">
          <div className="flex items-center gap-1.5">
            <Rows3 size={13} className={fromMe ? "text-white/80" : "text-[var(--primary)]"} />
            <p className="text-[13px] font-semibold">{list?.title || "List"}</p>
          </div>
          {list?.description && (
            <p className={cn("text-[12px]", fromMe ? "text-white/80" : "text-[var(--muted-foreground)]")}>
              {list.description}
            </p>
          )}
          <div className={cn(
            "mt-1 flex items-center justify-center gap-1 py-1.5 rounded-xl border text-[12px] font-medium",
            fromMe ? "border-white/40 bg-white/10 text-white" : "border-[var(--primary)]/30 text-[var(--primary)]"
          )}>
            <Rows3 size={11} />
            {list?.buttonText || "View Options"}
          </div>
        </div>
      );
    }
    if (msg._error) return (
      <div className="flex items-center gap-1.5 text-[13px] text-red-500">
        <AlertCircle size={14} />
        <span>Failed to send</span>
      </div>
    );
    return text
      ? <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{text}</p>
      : <p className="text-[13px] italic text-[var(--muted-foreground)]">[Unsupported message type]</p>;
  };

  return (
    <div
      ref={msgRef}
      className={cn(
        "flex gap-2 max-w-[85%] md:max-w-[75%] group relative",
        fromMe ? "ml-auto flex-row-reverse" : "mr-auto",
        isHighlighted && "ring-2 ring-[var(--primary)] rounded-2xl ring-offset-2"
      )}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className={cn(
        "px-4 py-2.5 shadow-sm ring-1 ring-inset relative",
        fromMe
          ? "bg-[var(--primary)] text-white rounded-2xl rounded-br-sm ring-black/10"
          : "bg-white text-[var(--foreground)] rounded-2xl rounded-bl-sm ring-black/[0.04]",
        isEditing && "ring-2 ring-[var(--primary)] ring-offset-1"
      )}>
        <Content />
        <div className="flex items-center justify-end gap-1.5 mt-1.5">
          <span className={cn("text-[11px] tabular-nums font-medium", fromMe ? "text-white/80" : "text-[var(--muted-foreground)]/80")}>
            {formatMessageTime(ts)}
          </span>
          {fromMe && <span className="flex-shrink-0 opacity-80"><StatusIcon /></span>}
        </div>
      </div>

      {/* Floating Action Toolbar (visible on hover) */}
      {hovered && !isEditing && (
        <div className={cn(
          "absolute top-0 -translate-y-1/2 flex items-center gap-1 p-1 rounded-full glass-panel shadow-md z-10 animate-fade-in",
          fromMe ? "right-4 flex-row-reverse" : "left-4 flex-row"
        )}>
          {/* Mark read (only for incoming) */}
          {!fromMe && (
            <button
              title="Mark as read"
              onClick={() => onMarkRead(msg)}
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--hover-overlay)] transition-colors text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <MailOpen size={14} />
            </button>
          )}
          {/* Mark unread */}
          <button
            title="Mark as unread"
            onClick={() => onMarkUnread(msg)}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--hover-overlay)] transition-colors text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <MailX size={14} />
          </button>
          {/* Edit (own text messages only) */}
          {fromMe && type === "text" && (
            <button
              title="Edit message"
              onClick={() => onStartEdit(msg)}
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--hover-overlay)] transition-colors text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <Pencil size={14} />
            </button>
          )}
          {/* Delete (own messages only) */}
          {fromMe && (
            <button
              title="Delete for everyone"
              onClick={() => onDeleteMsg(msg)}
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-red-500/10 transition-colors text-[var(--muted-foreground)] hover:text-red-500"
            >
              <Trash2 size={14} />
            </button>
          )}
          {/* Base64 download (media only) */}
          {isMediaMessage(msg) && (
            <button
              title="Download media"
              onClick={() => onGetBase64(msg)}
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--hover-overlay)] transition-colors text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              <Download size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Chat Actions Menu (three-dot in header)
// ──────────────────────────────────────────────────────────────────────────────

function ChatActionsMenu({
  isOpen,
  onClose,
  onArchive,
  onUnarchive,
  onViewProfile,
  onSearchMessages,
  onSendPresence,
  isArchived,
  isGroup,
}: {
  isOpen: boolean;
  onClose: () => void;
  onArchive: () => void;
  onUnarchive: () => void;
  onViewProfile: () => void;
  onSearchMessages: () => void;
  onSendPresence: () => void;
  isArchived: boolean;
  isGroup: boolean;
}) {
  if (!isOpen) return null;

  const items = [
    {
      icon: Search,
      label: "Search messages",
      action: onSearchMessages,
    },
    {
      icon: ImageIcon,
      label: "View profile picture",
      action: onViewProfile,
    },
    ...(!isGroup ? [{
      icon: Keyboard,
      label: "Send presence",
      action: onSendPresence,
    }] : []),
    {
      icon: isArchived ? ArchiveX : Archive,
      label: isArchived ? "Unarchive chat" : "Archive chat",
      action: isArchived ? onUnarchive : onArchive,
      danger: false,
    },
  ];

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-20" onClick={onClose} />
      <div className="absolute right-4 top-full mt-1 bg-white rounded-xl shadow-xl border border-[var(--border)] py-1.5 z-30 w-52 animate-fade-in">
        {items.map(item => (
          <button
            key={item.label}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors"
            onClick={() => { item.action(); onClose(); }}
          >
            <item.icon size={14} className={item.danger ? "text-red-400" : "text-[var(--muted-foreground)]"} />
            <span className={item.danger ? "text-red-500" : ""}>{item.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Inline Message Editor
// ──────────────────────────────────────────────────────────────────────────────

function InlineMessageEditor({
  editing,
  onSave,
  onCancel,
  saving,
}: {
  editing: EditingState;
  onSave: (text: string) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [text, setText] = useState(editing.currentText);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
    textareaRef.current?.select();
  }, []);

  return (
    <div className="fixed bottom-24 left-1/2 -translate-x-1/2 w-full max-w-lg px-4 z-40 animate-fade-in">
      <div className="bg-white rounded-2xl shadow-2xl border border-[var(--border)] overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2 border-b border-[var(--border)] bg-[var(--muted)]">
          <Pencil size={13} className="text-[var(--primary)]" />
          <span className="text-[12px] font-semibold text-[var(--foreground)]">Edit message</span>
          <button onClick={onCancel} className="ml-auto w-6 h-6 rounded-full hover:bg-[var(--border)] flex items-center justify-center">
            <X size={13} />
          </button>
        </div>
        <textarea
          ref={textareaRef}
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSave(text); }
            if (e.key === 'Escape') onCancel();
          }}
          className="w-full px-4 py-3 text-[14px] resize-none focus-visible:outline-none min-h-[80px] max-h-36"
          disabled={saving}
        />
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--border)] bg-[var(--muted)]/50">
          <p className="text-[11px] text-[var(--muted-foreground)]">Enter to save · Esc to cancel</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onCancel} disabled={saving}>Cancel</Button>
            <Button size="sm" onClick={() => onSave(text)} disabled={saving || !text.trim()}>
              {saving ? <Loader2 size={13} className="animate-spin mr-1" /> : null}
              Save
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Main Page
// ──────────────────────────────────────────────────────────────────────────────

export default function ChatsPage() {
  const [chats,           setChats]          = useState<EvolutionChat[]>([]);
  const [chatsLoading,    setChatsLoading]    = useState(true);
  const [chatsError,      setChatsError]      = useState<string | null>(null);
  const [refreshingChats, setRefreshingChats] = useState(false);

  const [selectedJid,    setSelectedJid]    = useState<string | null>(null);
  const [messages,       setMessages]       = useState<EvolutionMessage[]>([]);
  const [msgsLoading,    setMsgsLoading]    = useState(false);
  const [msgsError,      setMsgsError]      = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [chatTab,     setChatTab]     = useState<ChatTab>("all");
  const [composerText, setComposerText] = useState("");
  const [sending,      setSending]      = useState(false);

  // Chat state (archive, profile pics)
  const [chatState, setChatState] = useState<ChatState>({
    archived: new Set(),
    profilePics: new Map(),
    profilePicLoading: new Set(),
  });

  // UI overlay state
  const [showChatMenu,      setShowChatMenu]      = useState(false);
  const [showPresenceMenu,  setShowPresenceMenu]  = useState(false);
  const [showContactSearch, setShowContactSearch] = useState(false);
  const [showMsgSearch,     setShowMsgSearch]     = useState(false);
  const [profilePicModal,   setProfilePicModal]   = useState<{ name: string; url: string | null } | null>(null);
  const [deleteTarget,      setDeleteTarget]      = useState<EvolutionMessage | null>(null);
  const [deleting,          setDeleting]          = useState(false);
  const [editingState,      setEditingState]      = useState<EditingState | null>(null);
  const [savingEdit,        setSavingEdit]        = useState(false);
  const [highlightMsgId,    setHighlightMsgId]    = useState<string | null>(null);
  const [sendingPresence,   setSendingPresence]   = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const addToast = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = ++toastCounter;
    setToasts(prev => [...prev, { id, text, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  }, []);
  const removeToast = useCallback((id: number) => setToasts(prev => prev.filter(t => t.id !== id)), []);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerRef    = useRef<HTMLTextAreaElement>(null);
  const msgRefs        = useRef<Map<string, HTMLDivElement>>(new Map());

  // Guards
  const chatsFetching = useRef(false);
  const msgsFetching  = useRef(false);
  const lastChatsHash = useRef<string>("");
  const lastMsgsHash  = useRef<string>("");

  // ── Chats polling ──────────────────────────────────────────────────────────

  const loadChats = useCallback(async (showSpinner = false) => {
    if (chatsFetching.current) return;
    chatsFetching.current = true;
    if (showSpinner) setRefreshingChats(true);

    try {
      const res = await getChats();
      const data = res.data ?? [];
      const hash = JSON.stringify(data.map(c => `${c.remoteJid}:${c.lastMessageTimestamp}:${c.unreadCount}`));
      if (hash !== lastChatsHash.current) {
        lastChatsHash.current = hash;
        setChats(data);
      }
      setChatsError(null);
    } catch (err) {
      setChatsError(err instanceof Error ? err.message : "Failed to load chats");
    } finally {
      setChatsLoading(false);
      setRefreshingChats(false);
      chatsFetching.current = false;
    }
  }, []);

  useEffect(() => {
    loadChats();
    const timer = setInterval(() => loadChats(), CHATS_POLL_MS);
    return () => clearInterval(timer);
  }, [loadChats]);

  // ── Messages polling ───────────────────────────────────────────────────────

  const loadMessages = useCallback(async (jid: string, showSpinner = false) => {
    if (msgsFetching.current) return;
    msgsFetching.current = true;
    if (showSpinner) setMsgsLoading(true);

    try {
      const res = await getChatMessages(jid, 80);
      const data = res.data ?? [];
      const hash = JSON.stringify(data.map(m => `${m.id}:${m.status}`));
      if (hash !== lastMsgsHash.current) {
        lastMsgsHash.current = hash;
        setMessages(data);
      }
      setMsgsError(null);

      // Auto-mark last incoming as read
      const lastIn = [...data].reverse().find(m => !m.key.fromMe);
      if (lastIn) markChatRead(jid, lastIn.key.id, false).catch(() => {});
    } catch (err) {
      setMsgsError(err instanceof Error ? err.message : "Failed to load messages");
    } finally {
      setMsgsLoading(false);
      msgsFetching.current = false;
    }
  }, []);

  useEffect(() => {
    lastMsgsHash.current = "";
    if (!selectedJid) { setMessages([]); return; }
    loadMessages(selectedJid, true);
    const timer = setInterval(() => loadMessages(selectedJid), MSGS_POLL_MS);
    return () => clearInterval(timer);
  }, [selectedJid, loadMessages]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── Auto-load profile pic when selecting a chat ───────────────────────────

  useEffect(() => {
    if (!selectedJid) return;
    if (chatState.profilePics.has(selectedJid)) return;  // already cached
    if (chatState.profilePicLoading.has(selectedJid)) return;

    setChatState(prev => ({
      ...prev,
      profilePicLoading: new Set([...prev.profilePicLoading, selectedJid]),
    }));

    fetchProfilePic(selectedJid)
      .then(res => {
        const url = res.data?.profilePictureUrl ?? null;
        setChatState(prev => {
          const newPics = new Map(prev.profilePics);
          newPics.set(selectedJid, url);
          const newLoading = new Set(prev.profilePicLoading);
          newLoading.delete(selectedJid);
          return { ...prev, profilePics: newPics, profilePicLoading: newLoading };
        });
      })
      .catch(() => {
        setChatState(prev => {
          const newPics = new Map(prev.profilePics);
          newPics.set(selectedJid, null);
          const newLoading = new Set(prev.profilePicLoading);
          newLoading.delete(selectedJid);
          return { ...prev, profilePics: newPics, profilePicLoading: newLoading };
        });
      });
  }, [selectedJid, chatState.profilePics, chatState.profilePicLoading]);

  // ── Supabase Realtime ──────────────────────────────────────────────────────

  useEffect(() => {
    // Use the singleton — never recreate the browser client
    const supabase = getBrowserClient();
    const channel = supabase.channel('public:webhook_events')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'webhook_events' },
        () => {
          loadChats();
          if (selectedJid) loadMessages(selectedJid);
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [selectedJid, loadChats, loadMessages]);

  // ── Event handlers ─────────────────────────────────────────────────────────

  const handleSelectChat = (jid: string) => {
    if (jid === selectedJid) return;
    setSelectedJid(jid);
    setComposerText("");
    setMsgsError(null);
    setShowMsgSearch(false);
    setEditingState(null);
    setHighlightMsgId(null);
    // Optimistically clear unread badge
    setChats(prev => prev.map(c => c.remoteJid === jid ? { ...c, unreadCount: 0 } : c));
  };

  // Unified send handler — accepts any MessagePayload (all 11 types)
  const handleSendMessage = useCallback(async (payload: MessagePayload) => {
    if (!selectedJid || sending) return;
    setSending(true);

    // Build an optimistic message bubble for instant UI feedback
    const optId = `opt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optMsg: EvolutionMessage = {
      id: optId,
      key: { remoteJid: selectedJid, fromMe: true, id: optId },
      message: buildOptimisticMessage(payload),
      messageTimestamp: Math.floor(Date.now() / 1000),
      status: "PENDING",
      _optimistic: true,
    };
    setMessages(prev => [...prev, optMsg]);
    lastMsgsHash.current = "";

    try {
      await sendMessage(payload);
      await loadMessages(selectedJid);
    } catch (err) {
      // Mark as failed but keep bubble visible
      setMessages(prev => prev.map(m =>
        m.id === optId
          ? { ...m, _error: err instanceof Error ? err.message : "Failed to send", status: "FAILED" }
          : m
      ));
      addToast(err instanceof Error ? err.message : "Failed to send message", "error");
    } finally {
      setSending(false);
    }
  }, [selectedJid, sending, loadMessages, addToast]);

  // Legacy text-only send (kept for keyboard shortcut in the textarea)
  const handleSend = async () => {
    const text = composerText.trim();
    if (!text || !selectedJid || sending) return;
    setComposerText("");
    await handleSendMessage({ messageType: "text", remoteJid: selectedJid, text });
    composerRef.current?.focus();
  };

  // ── Archive/Unarchive ──────────────────────────────────────────────────────

  const handleArchive = async (jid: string, archive: boolean) => {
    const chat = chats.find(c => c.remoteJid === jid);
    if (!chat) return;

    // Find a last message key from this chat's messages
    const lastMsg = [...messages].reverse().find(m => m.key?.remoteJid) ?? messages[messages.length - 1];
    if (!lastMsg) {
      addToast("No messages available to anchor archive action", "error");
      return;
    }

    const lastMessageKey: MessageKey = {
      remoteJid: lastMsg.key.remoteJid,
      fromMe: lastMsg.key.fromMe,
      id: lastMsg.key.id,
    };

    // Optimistic update
    setChatState(prev => {
      const next = new Set(prev.archived);
      archive ? next.add(jid) : next.delete(jid);
      return { ...prev, archived: next };
    });

    try {
      await archiveChat(jid, archive, lastMessageKey);
      addToast(archive ? "Chat archived" : "Chat unarchived");
    } catch (err) {
      // Rollback
      setChatState(prev => {
        const next = new Set(prev.archived);
        archive ? next.delete(jid) : next.add(jid);
        return { ...prev, archived: next };
      });
      addToast(err instanceof Error ? err.message : "Failed to archive chat", "error");
    }
  };

  // ── Mark Unread ───────────────────────────────────────────────────────────

  const handleMarkUnread = async (msg: EvolutionMessage) => {
    if (!selectedJid) return;
    const lastMessageKey: MessageKey = {
      remoteJid: msg.key.remoteJid,
      fromMe: msg.key.fromMe,
      id: msg.key.id,
    };

    // Optimistic update
    setChats(prev => prev.map(c =>
      c.remoteJid === selectedJid ? { ...c, unreadCount: Math.max(c.unreadCount + 1, 1) } : c
    ));

    try {
      await markChatUnread(selectedJid, lastMessageKey);
      addToast("Marked as unread");
    } catch {
      setChats(prev => prev.map(c =>
        c.remoteJid === selectedJid ? { ...c, unreadCount: 0 } : c
      ));
      addToast("Failed to mark as unread", "error");
    }
  };

  // ── Mark Read ─────────────────────────────────────────────────────────────

  const handleMarkRead = async (msg: EvolutionMessage) => {
    if (!selectedJid) return;
    try {
      await markChatRead(selectedJid, msg.key.id, msg.key.fromMe);
      setChats(prev => prev.map(c =>
        c.remoteJid === selectedJid ? { ...c, unreadCount: 0 } : c
      ));
      addToast("Marked as read");
    } catch {
      addToast("Failed to mark as read", "error");
    }
  };

  // ── Delete Message ────────────────────────────────────────────────────────

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || !selectedJid) return;
    setDeleting(true);

    const msgId = deleteTarget.key?.id ?? deleteTarget.id;

    // Optimistic remove
    setMessages(prev => prev.filter(m => (m.key?.id ?? m.id) !== msgId));
    lastMsgsHash.current = "";

    try {
      await deleteMessageEveryone(
        selectedJid,
        msgId,
        deleteTarget.key.fromMe,
        deleteTarget.key.participant
      );
      addToast("Message deleted for everyone");
    } catch (err) {
      // Rollback
      setMessages(prev => [...prev, deleteTarget].sort(
        (a, b) => Number(a.messageTimestamp ?? 0) - Number(b.messageTimestamp ?? 0)
      ));
      lastMsgsHash.current = "";
      addToast(err instanceof Error ? err.message : "Failed to delete message", "error");
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  // ── Edit Message ──────────────────────────────────────────────────────────

  const handleStartEdit = (msg: EvolutionMessage) => {
    const text = extractMessageText(msg);
    setEditingState({
      msgId: msg.key?.id ?? msg.id,
      remoteJid: msg.key.remoteJid,
      originalText: text,
      currentText: text,
    });
  };

  const handleSaveEdit = async (newText: string) => {
    if (!editingState || !selectedJid) return;
    setSavingEdit(true);

    // Optimistic update
    setMessages(prev => prev.map(m => {
      const id = m.key?.id ?? m.id;
      if (id !== editingState.msgId) return m;
      return {
        ...m,
        message: { ...(m.message ?? {}), conversation: newText, extendedTextMessage: undefined },
      };
    }));
    lastMsgsHash.current = "";

    try {
      const msgKey: MessageKey = {
        remoteJid: editingState.remoteJid,
        fromMe: true,
        id: editingState.msgId,
      };
      await editMessage(editingState.remoteJid, editingState.msgId, true, newText);
      addToast("Message updated");
      setEditingState(null);
    } catch (err) {
      // Rollback
      setMessages(prev => prev.map(m => {
        const id = m.key?.id ?? m.id;
        if (id !== editingState.msgId) return m;
        return {
          ...m,
          message: { ...(m.message ?? {}), conversation: editingState.originalText },
        };
      }));
      lastMsgsHash.current = "";
      addToast(err instanceof Error ? err.message : "Failed to update message", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  // ── Get Media Base64 ──────────────────────────────────────────────────────

  const handleGetBase64 = async (msg: EvolutionMessage) => {
    const msgId = msg.key?.id ?? msg.id;
    const isAudio = getMsgType(msg) === "audio";
    addToast("Downloading media…", "info");

    try {
      const res = await getMediaBase64(msgId, isAudio);
      const { base64, mimetype, fileName } = res.data;
      // Trigger browser download
      const link = document.createElement("a");
      link.href = `data:${mimetype};base64,${base64}`;
      link.download = fileName ?? `media_${msgId}`;
      link.click();
      addToast("Media downloaded");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to download media", "error");
    }
  };

  // ── Send Presence ─────────────────────────────────────────────────────────

  const handleSendPresence = async (presence: PresenceType) => {
    if (!selectedJid) return;
    setSendingPresence(true);
    try {
      await sendPresenceUpdate(selectedJid, presence);
      addToast(`Presence sent: ${presence}`);
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Failed to send presence", "error");
    } finally {
      setSendingPresence(false);
    }
  };

  // ── View Profile Pic ──────────────────────────────────────────────────────

  const handleViewProfile = () => {
    if (!selectedJid || !selectedChat) return;
    const name = safeName(selectedChat.displayName) || selectedChat.phoneDisplay || "Contact";
    const url = chatState.profilePics.get(selectedJid) ?? null;
    setProfilePicModal({ name, url });
  };

  // ── Jump to message (from search) ─────────────────────────────────────────

  const handleJumpToMsg = (msgId: string) => {
    const el = msgRefs.current.get(msgId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightMsgId(msgId);
      setTimeout(() => setHighlightMsgId(null), 2500);
    }
    setShowMsgSearch(false);
  };

  // ── Derived values ─────────────────────────────────────────────────────────

  const filteredChats = chats
    .filter(c => {
      const isArch = chatState.archived.has(c.remoteJid);
      if (chatTab === "archived") return isArch;
      if (chatTab === "direct")   return !c.isGroup && !isArch;
      if (chatTab === "groups")   return  c.isGroup && !isArch;
      return !isArch; // "all" excludes archived
    })
    .filter(c => {
      const q = searchQuery.toLowerCase();
      if (!q) return true;
      return (
        c.displayName.toLowerCase().includes(q) ||
        c.phoneDisplay.toLowerCase().includes(q)
      );
    });

  const directCount  = chats.filter(c => !c.isGroup && !chatState.archived.has(c.remoteJid)).length;
  const groupCount   = chats.filter(c =>  c.isGroup && !chatState.archived.has(c.remoteJid)).length;
  const archiveCount = chats.filter(c => chatState.archived.has(c.remoteJid)).length;
  const totalUnread  = chats.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);

  const selectedChat = chats.find(c => c.remoteJid === selectedJid) ?? null;
  const isSelectedArchived = selectedJid ? chatState.archived.has(selectedJid) : false;

  const messageGroups: { date: string; messages: EvolutionMessage[] }[] = [];
  for (const msg of messages) {
    const label = formatDateSeparator(toMs(msg.messageTimestamp));
    const last  = messageGroups[messageGroups.length - 1];
    if (last && last.date === label) last.messages.push(msg);
    else messageGroups.push({ date: label, messages: [msg] });
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full w-full overflow-hidden" style={{ background: 'var(--background)' }}>

      {/* ── LEFT PANEL: Conversation list ─────────────────────────────────── */}
      <aside
        className="w-[340px] shrink-0 flex flex-col h-full"
        style={{ background: 'var(--chat-sidebar-bg)', borderRight: '1px solid var(--chat-sidebar-border)' }}
      >
        {/* Sidebar Header */}
        <div
          className="px-4 pt-4 pb-3 shrink-0 border-b"
          style={{ background: 'var(--chat-sidebar-header)', borderColor: 'var(--chat-sidebar-border)' }}
        >
          {/* Title row */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <h1 className="text-[15px] font-bold" style={{ color: 'var(--foreground)' }}>Inbox</h1>
              {totalUnread > 0 && (
                <span
                  className="min-w-[20px] h-5 px-1.5 rounded-full text-white text-[10px] font-bold flex items-center justify-center tabular-nums"
                  style={{ background: 'var(--online-dot)' }}
                >
                  {totalUnread > 99 ? "99+" : totalUnread}
                </span>
              )}
            </div>
            <div className="flex items-center gap-0.5">
              <button
                id="contacts-search-btn"
                onClick={() => setShowContactSearch(true)}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--muted)]"
                title="Search contacts"
              >
                <Users size={15} style={{ color: 'var(--muted-foreground)' }} />
              </button>
              <button
                id="chats-refresh-btn"
                onClick={() => loadChats(true)}
                disabled={refreshingChats}
                className="w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--muted)]"
                title="Refresh"
              >
                <RefreshCw size={14} style={{ color: 'var(--muted-foreground)' }} className={refreshingChats ? "animate-spin" : ""} />
              </button>

            </div>
          </div>

          {/* Filter Tabs */}
          <div
            className="flex items-center gap-0.5 p-1 rounded-xl mb-3"
            style={{ background: 'var(--chat-sidebar-search-bg)' }}
            role="tablist"
          >
            {(["all", "direct", "groups", "archived"] as const).map(tab => (
              <button
                key={tab}
                role="tab"
                aria-selected={chatTab === tab}
                onClick={() => setChatTab(tab)}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg",
                  "text-[11px] font-semibold capitalize transition-all duration-150 whitespace-nowrap",
                  chatTab === tab
                    ? "bg-[var(--card)] shadow-sm"
                    : "hover:bg-black/5"
                )}
                style={{
                  color: chatTab === tab ? 'var(--foreground)' : 'var(--muted-foreground)',
                }}
              >
                {tab === "all" && "All"}
                {tab === "direct" && (
                  <>
                    <MessageCircle size={10} />
                    DMs
                    {directCount > 0 && <span className="tabular-nums opacity-70">{directCount}</span>}
                  </>
                )}
                {tab === "groups" && (
                  <>
                    <Users size={10} />
                    Groups
                    {groupCount > 0 && <span className="tabular-nums opacity-70">{groupCount}</span>}
                  </>
                )}
                {tab === "archived" && (
                  <>
                    <Archive size={10} />
                    {archiveCount > 0 && <span className="tabular-nums opacity-70">{archiveCount}</span>}
                  </>
                )}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted-foreground)' }} />
            <input
              id="chats-search"
              type="text"
              placeholder="Search conversations…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-8 pr-3 text-[13px] rounded-xl border-none outline-none"
              style={{
                background: 'var(--chat-sidebar-search-bg)',
                color: 'var(--foreground)',
              }}
            />
          </div>
        </div>

        {/* Conversation List */}
        <div className="flex-1 overflow-y-auto" role="list">
          {chatsLoading ? (
            <ChatListSkeleton />
          ) : chatsError ? (
            chatsError === "No WhatsApp instance connected" ? (
              <div className="flex flex-col items-center justify-center h-full gap-5 px-6 text-center py-20">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shadow-2xs">
                  <Smartphone size={24} className="text-amber-600 animate-pulse" strokeWidth={1.5} />
                </div>
                <div className="space-y-1.5 max-w-xs">
                  <p className="text-[14px] font-semibold" style={{ color: 'var(--foreground)' }}>Connect WhatsApp Account</p>
                  <p className="text-[12.5px] leading-normal" style={{ color: 'var(--muted-foreground)' }}>
                    You need to link a WhatsApp instance in your campaigns settings to load your live chats inbox.
                  </p>
                </div>
                <Link href="/instances">
                  <Button size="sm" className="h-8 font-semibold px-4 shadow-sm bg-[var(--primary)] hover:bg-[var(--primary)]/90 text-white flex items-center gap-1.5">
                    Link WhatsApp Account
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center py-20">
                <WifiOff size={28} style={{ color: 'var(--muted-foreground)' }} strokeWidth={1.5} />
                <p className="text-[13px] font-medium" style={{ color: 'var(--foreground)' }}>{chatsError}</p>
                <button
                  onClick={() => loadChats(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors hover:bg-[var(--muted)]"
                  style={{ borderColor: 'var(--border)', color: 'var(--foreground)' }}
                >
                  <RefreshCw size={12} /> Retry
                </button>
              </div>
            )
          ) : filteredChats.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-2 px-6 text-center py-16">
              <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-2" style={{ background: 'var(--muted)' }}>
                {searchQuery
                  ? <Search size={22} style={{ color: 'var(--muted-foreground)' }} strokeWidth={1.5} />
                  : chatTab === "archived"
                    ? <Archive size={22} style={{ color: 'var(--muted-foreground)' }} strokeWidth={1.5} />
                    : <Inbox size={22} style={{ color: 'var(--muted-foreground)' }} strokeWidth={1.5} />
                }
              </div>
              <p className="text-[13px] font-semibold" style={{ color: 'var(--foreground)' }}>
                {searchQuery ? `No results for "${searchQuery}"` : chatTab === "archived" ? "No archived chats" : "No conversations"}
              </p>
            </div>
          ) : (
            <>
              {filteredChats.map(chat => (
                <ChatListItem
                  key={chat.remoteJid}
                  chat={chat}
                  isActive={chat.remoteJid === selectedJid}
                  isArchived={chatState.archived.has(chat.remoteJid)}
                  profilePicUrl={chatState.profilePics.get(chat.remoteJid)}
                  onClick={() => handleSelectChat(chat.remoteJid)}
                />
              ))}
              <p className="text-[11px] text-center py-4" style={{ color: 'var(--muted-foreground)' }}>
                {filteredChats.length} conversation{filteredChats.length !== 1 ? "s" : ""}
              </p>
            </>
          )}
        </div>
      </aside>

      {/* ── RIGHT PANEL: Chat area + optional panels ───────────────────────── */}
      <div className="flex-1 flex h-full overflow-hidden">
        {/* Main chat view */}
        <div className="flex-1 flex flex-col h-full overflow-hidden" style={{ background: 'var(--chat-bg)' }}>
          {!selectedJid ? (
            <div className="flex flex-col items-center justify-center h-full gap-5" style={{ background: 'var(--chat-bg)' }}>
              <div
                className="w-20 h-20 rounded-3xl flex items-center justify-center"
                style={{ background: 'rgba(255,255,255,0.5)', backdropFilter: 'blur(8px)' }}
              >
                <MessageCircle size={36} style={{ color: 'var(--muted-foreground)' }} strokeWidth={1.5} />
              </div>
              <div className="text-center">
                <p className="text-[16px] font-semibold" style={{ color: 'var(--foreground)' }}>Select a conversation</p>
                <p className="text-[13px] mt-1 max-w-xs" style={{ color: 'var(--muted-foreground)' }}>Choose a chat from the left to view messages and reply.</p>
              </div>
            </div>
          ) : (
            <>
              {/* ── Chat Header ─────────────────────────────────────────────── */}
              <header
                className="h-[60px] shrink-0 flex items-center gap-3 px-5 z-10 border-b"
                style={{ background: 'var(--chat-header-bg)', borderColor: 'var(--chat-header-border)' }}
              >
                {selectedChat && (() => {
                  const name = safeName(selectedChat.displayName) || selectedChat.phoneDisplay || "Unknown";
                  const picUrl = chatState.profilePics.get(selectedJid) ?? null;
                  return (
                    <>
                      <button
                        onClick={handleViewProfile}
                        className="flex-shrink-0 hover:opacity-80 transition-opacity"
                        title="View profile"
                      >
                        <div className="relative">
                          <Avatar name={name} size={38} picUrl={picUrl} />
                          {/* Online dot placeholder */}
                          <div
                            className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2"
                            style={{ background: 'var(--online-dot)', borderColor: 'var(--chat-header-bg)' }}
                          />
                        </div>
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-semibold leading-tight truncate" style={{ color: 'var(--foreground)' }}>
                          {name}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {selectedChat.isGroup ? (
                            <>
                              <Users size={10} style={{ color: 'var(--muted-foreground)' }} />
                              <span className="text-[11px]" style={{ color: 'var(--muted-foreground)' }}>Group</span>
                            </>
                          ) : selectedChat.phoneDisplay ? (
                            <>
                              <Phone size={10} style={{ color: 'var(--muted-foreground)' }} />
                              <span className="text-[11px] font-mono" style={{ color: 'var(--muted-foreground)' }}>{selectedChat.phoneDisplay}</span>
                            </>
                          ) : null}
                          {isSelectedArchived && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-medium" style={{ background: 'var(--muted)', color: 'var(--muted-foreground)' }}>
                              <Archive size={9} />Archived
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Header Actions */}
                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          id="msg-search-toggle"
                          onClick={() => setShowMsgSearch(true)}
                          className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/[0.06]"
                          title="Search messages"
                        >
                          <Search size={16} style={{ color: 'var(--muted-foreground)' }} />
                        </button>
                        <button
                          id="messages-refresh-btn"
                          onClick={() => selectedJid && loadMessages(selectedJid)}
                          className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/[0.06]"
                          title="Refresh messages"
                        >
                          <RefreshCw size={15} style={{ color: 'var(--muted-foreground)' }} />
                        </button>
                        <div className="relative">
                          <button
                            id="chat-actions-btn"
                            onClick={() => setShowChatMenu(v => !v)}
                            className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-black/[0.06]"
                            title="More options"
                          >
                            <MoreVertical size={17} style={{ color: 'var(--muted-foreground)' }} />
                          </button>
                          <ChatActionsMenu
                            isOpen={showChatMenu}
                            onClose={() => setShowChatMenu(false)}
                            onArchive={() => handleArchive(selectedJid, true)}
                            onUnarchive={() => handleArchive(selectedJid, false)}
                            onViewProfile={handleViewProfile}
                            onSearchMessages={() => setShowMsgSearch(true)}
                            onSendPresence={() => setShowPresenceMenu(v => !v)}
                            isArchived={isSelectedArchived}
                            isGroup={selectedChat.isGroup}
                          />
                          {showPresenceMenu && (
                            <PresenceMenu
                              onSelect={handleSendPresence}
                              onClose={() => setShowPresenceMenu(false)}
                              loading={sendingPresence}
                            />
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </header>

              {/* ── Chat Canvas ─────────────────────────────────────────────── */}
              <div className="flex-1 flex flex-col min-h-0 relative" style={{ background: 'var(--chat-bg)' }}>
                {/* Subtle dot pattern overlay */}
                <div
                  className="absolute inset-0 z-0 pointer-events-none"
                  style={{
                    backgroundImage: `url("data:image/svg+xml,%3Csvg width='18' height='18' viewBox='0 0 18 18' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='%23000000' fill-opacity='1' fill-rule='evenodd'%3E%3Ccircle cx='3' cy='3' r='0.8'/%3E%3C/g%3E%3C/svg%3E")`,
                    opacity: 0.04,
                  }}
                />

                {/* Messages Scroll Container */}
                <div className="flex-1 overflow-y-auto z-10" aria-label="Message history">
                  <div className="px-6 py-6 space-y-1">
                    {msgsLoading && messages.length === 0 ? (
                      <MessageSkeleton />
                    ) : msgsError ? (
                      <div className="flex flex-col items-center justify-center py-16 gap-3">
                        <WifiOff size={28} style={{ color: 'var(--muted-foreground)' }} strokeWidth={1.5} />
                        <p className="text-[13px] font-medium" style={{ color: 'var(--foreground)' }}>Failed to load messages</p>
                        <p className="text-[12px]" style={{ color: 'var(--muted-foreground)' }}>{msgsError}</p>
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-16 gap-3">
                        <div
                          className="w-14 h-14 rounded-2xl flex items-center justify-center"
                          style={{ background: 'rgba(255,255,255,0.6)' }}
                        >
                          <MessageCircle size={24} style={{ color: 'var(--muted-foreground)' }} strokeWidth={1.5} />
                        </div>
                        <p className="text-[13px] font-medium" style={{ color: 'var(--foreground)' }}>No messages yet</p>
                        <p className="text-[12px]" style={{ color: 'var(--muted-foreground)' }}>Start the conversation</p>
                      </div>
                    ) : (
                      messageGroups.map(group => (
                        <div key={group.date}>
                          {/* Date separator pill */}
                          <div className="flex items-center justify-center my-5">
                            <span
                              className="text-[12px] font-medium px-3 py-1 rounded-full shadow-sm"
                              style={{
                                background: 'var(--date-sep-bg)',
                                color: 'var(--date-sep-text)',
                                backdropFilter: 'blur(8px)',
                              }}
                            >
                              {group.date}
                            </span>
                          </div>
                          <div className="flex flex-col gap-[5px]">
                            {group.messages.map((msg, i) => {
                              const msgId = msg.key?.id ?? msg.id;
                              return (
                                <MessageBubble
                                  key={`${i}-${msgId}-${String(msg.key.fromMe)}`}
                                  msg={msg}
                                  editingId={editingState?.msgId ?? null}
                                  onStartEdit={handleStartEdit}
                                  onDeleteMsg={setDeleteTarget}
                                  onMarkRead={handleMarkRead}
                                  onMarkUnread={handleMarkUnread}
                                  onGetBase64={handleGetBase64}
                                  highlightId={highlightMsgId}
                                  msgRef={el => {
                                    if (el) msgRefs.current.set(msgId, el);
                                    else msgRefs.current.delete(msgId);
                                  }}
                                />
                              );
                            })}
                          </div>
                        </div>
                      ))
                    )}
                    <div ref={messagesEndRef} className="h-2" />
                  </div>
                </div>

                {/* Inline Edit overlay */}
                {editingState && (
                  <InlineMessageEditor
                    editing={editingState}
                    onSave={handleSaveEdit}
                    onCancel={() => setEditingState(null)}
                    saving={savingEdit}
                  />
                )}

                {/* Message Composer */}
                <MessageComposer
                  remoteJid={selectedJid}
                  onSend={handleSendMessage}
                  sending={sending}
                />
              </div>
            </>
          )}
        </div>

        {/* Message Search Panel */}
        {showMsgSearch && selectedJid && (
          <MessageSearchPanel
            remoteJid={selectedJid}
            onClose={() => setShowMsgSearch(false)}
            onJumpTo={handleJumpToMsg}
          />
        )}
      </div>

      {/* ── Modals ──────────────────────────────────────────────────────────── */}
      {profilePicModal && (
        <ProfilePicModal
          name={profilePicModal.name}
          picUrl={profilePicModal.url}
          onClose={() => setProfilePicModal(null)}
        />
      )}

      {deleteTarget && (
        <DeleteConfirmModal
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteTarget(null)}
          loading={deleting}
        />
      )}

      {showContactSearch && (
        <ContactSearchModal
          onClose={() => setShowContactSearch(false)}
          onCheckWhatsApp={() => {}}
        />
      )}

      {/* ── Toast Notifications ────────────────────────────────────────────── */}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
