"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import {
  getChats,
  getChatMessages,
  markChatRead,
  sendChatMessage,
  type EvolutionChat,
  type EvolutionMessage,
} from "@/lib/api";
import { createClient } from "@/utils/supabase/client";
import {
  Search,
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
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

// ──────────────────────────────────────────────────────────────────────────────
// Constants
// ──────────────────────────────────────────────────────────────────────────────

/** Names that the backend should already have filtered, but we double-check here. */
const PLACEHOLDER_NAMES = new Set(['você', 'voce', 'você', 'you']);

const CHATS_POLL_MS  = 30000;  // chat list refresh interval (fallback)
const MSGS_POLL_MS   = 30000;  // message list refresh interval (fallback)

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

/** Belt-and-suspenders: reject placeholder names that backend should have filtered already. */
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
    (m.audioMessage   ? "🎵 Audio message" : "") ||
    (m.stickerMessage ? "🙂 Sticker"       : "") ||
    (m.reactionMessage?.text ? `Reacted: ${m.reactionMessage.text}` : "") ||
    ""
  );
}

function getMsgType(msg: EvolutionMessage) {
  const m = msg.message;
  if (!m)                   return "other";
  if (m.conversation || m.extendedTextMessage) return "text";
  if (m.imageMessage)       return "image";
  if (m.audioMessage)       return "audio";
  if (m.documentMessage)    return "document";
  if (m.stickerMessage)     return "sticker";
  if (m.reactionMessage)    return "reaction";
  return "other";
}

// ──────────────────────────────────────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────────────────────────────────────

function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const safe = name?.trim() || "?";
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

function ChatListSkeleton() {
  return (
    <div className="flex flex-col">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border)]">
          <div className="skeleton w-10 h-10 rounded-full flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-32 rounded" />
            <div className="skeleton h-3 w-48 rounded" />
          </div>
          <div className="skeleton h-3 w-8 rounded flex-shrink-0" />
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
// Chat list item
// ──────────────────────────────────────────────────────────────────────────────

function ChatListItem({
  chat,
  isActive,
  onClick,
}: {
  chat: EvolutionChat;
  isActive: boolean;
  onClick: () => void;
}) {
  // Belt-and-suspenders: reject Você at render level too
  const name = safeName(chat.displayName) || chat.phoneDisplay || "Unknown Contact";

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-[calc(100%-16px)] mx-auto flex items-center gap-3 px-3 py-3 text-left rounded-xl",
        "transition-all duration-150 mb-0.5",
        isActive
          ? "bg-[var(--primary)]/5 shadow-sm ring-1 ring-inset ring-[var(--primary)]/10"
          : "hover:bg-[var(--muted)]/50"
      )}
      aria-current={isActive ? "true" : undefined}
      aria-label={`Open conversation with ${name}`}
    >
      {/* Avatar */}
      <div className="relative flex-shrink-0">
        <Avatar name={name} size={42} />
        {chat.isGroup && (
          <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[var(--muted)] border border-white flex items-center justify-center">
            <Users size={9} className="text-[var(--muted-foreground)]" />
          </div>
        )}
      </div>

      {/* Text content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className={cn(
            "text-[13px] truncate",
            chat.unreadCount > 0
              ? "font-semibold text-[var(--foreground)]"
              : "font-medium text-[var(--foreground)]"
          )}>
            {name}
          </span>
          <span className="text-[11px] text-[var(--muted-foreground)] flex-shrink-0 tabular-nums">
            {formatRelativeTime(chat.lastMessageTimestamp)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 mt-0.5">
          <span className={cn(
            "text-[12px] truncate",
            chat.unreadCount > 0
              ? "text-[var(--foreground)]"
              : "text-[var(--muted-foreground)]"
          )}>
            {chat.lastMessageText ? (
              <>
                {chat.lastMessageFromMe && (
                  <span className="text-[var(--primary)]">You: </span>
                )}
                {chat.lastMessageText}
              </>
            ) : (
              <span className="italic">No messages yet</span>
            )}
          </span>
          {chat.unreadCount > 0 && (
            <span className="flex-shrink-0 min-w-[18px] h-[18px] rounded-full bg-[var(--primary)] text-white text-[10px] font-bold flex items-center justify-center px-1 tabular-nums">
              {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Message bubble
// ──────────────────────────────────────────────────────────────────────────────

function MessageBubble({ msg }: { msg: EvolutionMessage }) {
  const fromMe = msg.key.fromMe;
  const text   = extractMessageText(msg);
  const type   = getMsgType(msg);
  const ts     = toMs(msg.messageTimestamp);

  const StatusIcon = () => {
    const s = (msg.status ?? "").toUpperCase();
    if (s === "READ" || s === "PLAYED")
      return <CheckCheck size={12} className="text-[#53bdeb]" />;
    if (s === "DELIVERY_ACK" || s === "DELIVERED")
      return <CheckCheck size={12} className="text-[var(--muted-foreground)]" />;
    if (s === "SERVER_ACK" || s === "SENT")
      return <Check size={12} className="text-[var(--muted-foreground)]" />;
    if (s === "PENDING")
      return <Circle size={12} className="text-[var(--muted-foreground)]" />;
    return null;
  };

  const Content = () => {
    if (type === "image") return (
      <div className="flex flex-col gap-1">
        <div className="w-48 h-36 rounded-lg bg-[var(--muted)] flex items-center justify-center">
          <ImageIcon size={24} className="text-[var(--muted-foreground)]" />
        </div>
        {text && <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{text}</p>}
      </div>
    );
    if (type === "document") return (
      <div className="flex items-center gap-2.5 min-w-[140px]">
        <div className="w-9 h-9 rounded-lg bg-[var(--primary-subtle)] flex items-center justify-center flex-shrink-0">
          <FileText size={16} className="text-[var(--primary)]" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium truncate">{text || "Document"}</p>
          <p className="text-[11px] text-[var(--muted-foreground)]">Document</p>
        </div>
      </div>
    );
    if (type === "audio") return (
      <div className="flex items-center gap-2.5 min-w-[120px]">
        <div className="w-8 h-8 rounded-full bg-[var(--muted)] flex items-center justify-center flex-shrink-0">
          <Mic size={14} className="text-[var(--muted-foreground)]" />
        </div>
        <div className="flex-1 h-1 bg-[var(--muted-foreground)]/30 rounded-full" />
        <span className="text-[11px] text-[var(--muted-foreground)]">Audio</span>
      </div>
    );
    if (type === "sticker")  return <span className="text-2xl">🙂</span>;
    if (type === "reaction") return <span className="text-xl">{msg.message?.reactionMessage?.text ?? "❤️"}</span>;
    return text
      ? <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{text}</p>
      : <p className="text-[13px] italic text-[var(--muted-foreground)]">[Unsupported message type]</p>;
  };

  return (
    <div className={cn("flex gap-2 max-w-[85%] md:max-w-[75%]", fromMe ? "ml-auto flex-row-reverse" : "mr-auto")}>
      <div className={cn(
        "px-4 py-2.5 shadow-sm ring-1 ring-inset",
        fromMe
          ? "bg-[var(--primary)] text-white rounded-2xl rounded-br-sm ring-black/10"
          : "bg-white text-[var(--foreground)] rounded-2xl rounded-bl-sm ring-black/[0.04]"
      )}>
        <Content />
        <div className="flex items-center justify-end gap-1.5 mt-1.5">
          <span className={cn("text-[11px] tabular-nums font-medium", fromMe ? "text-white/80" : "text-[var(--muted-foreground)]/80")}>
            {formatMessageTime(ts)}
          </span>
          {fromMe && <span className="flex-shrink-0 opacity-80"><StatusIcon /></span>}
        </div>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Main Page
// ──────────────────────────────────────────────────────────────────────────────

type ChatTab = "all" | "direct" | "groups";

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

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerRef    = useRef<HTMLTextAreaElement>(null);

  // Guards to prevent concurrent in-flight fetches
  const chatsFetching = useRef(false);
  const msgsFetching  = useRef(false);

  // Stable hash of last-sent data (dirty-check to avoid re-render on unchanged data)
  const lastChatsHash = useRef<string>("");
  const lastMsgsHash  = useRef<string>("");

  // ── Chats polling ──────────────────────────────────────────────────────────

  const loadChats = useCallback(async (showSpinner = false) => {
    if (chatsFetching.current) return; // prevent concurrent fetches
    chatsFetching.current = true;
    if (showSpinner) setRefreshingChats(true);

    try {
      const res = await getChats();
      const data = res.data ?? [];

      // Dirty-check: only update state if data has actually changed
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
    if (msgsFetching.current) return; // prevent concurrent fetches
    msgsFetching.current = true;
    if (showSpinner) setMsgsLoading(true);

    try {
      const res = await getChatMessages(jid, 80);
      const data = res.data ?? [];

      // Dirty-check: only update if messages changed
      const hash = JSON.stringify(data.map(m => `${m.id}:${m.status}`));
      if (hash !== lastMsgsHash.current) {
        lastMsgsHash.current = hash;
        setMessages(data);
      }
      setMsgsError(null);

      // Mark last incoming message as read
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
    lastMsgsHash.current = ""; // reset hash when chat changes
    if (!selectedJid) { setMessages([]); return; }
    loadMessages(selectedJid, true);
    const timer = setInterval(() => loadMessages(selectedJid), MSGS_POLL_MS);
    return () => clearInterval(timer);
  }, [selectedJid, loadMessages]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── Supabase Realtime ──────────────────────────────────────────────────────

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel('public:webhook_events')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'webhook_events' },
        (_payload) => {
          // A new webhook event means a new message or status update
          loadChats();
          if (selectedJid) {
            loadMessages(selectedJid);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedJid, loadChats, loadMessages]);

  // ── Event handlers ─────────────────────────────────────────────────────────

  const handleSelectChat = (jid: string) => {
    if (jid === selectedJid) return;
    setSelectedJid(jid);
    setComposerText("");
    setMsgsError(null);
    // Optimistically clear unread badge
    setChats(prev => prev.map(c => c.remoteJid === jid ? { ...c, unreadCount: 0 } : c));
  };

  const handleSend = async () => {
    const text = composerText.trim();
    if (!text || !selectedJid || sending) return;
    setSending(true);
    setComposerText("");

    // Optimistic message bubble
    const opt: EvolutionMessage = {
      id: `opt-${Date.now()}`,
      key: { remoteJid: selectedJid, fromMe: true, id: `opt-${Date.now()}` },
      message: { conversation: text },
      messageTimestamp: Math.floor(Date.now() / 1000),
      status: "PENDING",
    };
    setMessages(prev => [...prev, opt]);
    lastMsgsHash.current = ""; // force next poll to re-render

    try {
      await sendChatMessage(selectedJid, text);
      await loadMessages(selectedJid);
    } catch {
      setMessages(prev => prev.filter(m => m.id !== opt.id));
      setComposerText(text);
    } finally {
      setSending(false);
      composerRef.current?.focus();
    }
  };

  // ── Derived values ─────────────────────────────────────────────────────────

  const filteredChats = chats
    .filter(c => {
      if (chatTab === "direct") return !c.isGroup;
      if (chatTab === "groups") return  c.isGroup;
      return true;
    })
    .filter(c => {
      const q = searchQuery.toLowerCase();
      if (!q) return true;
      return (
        c.displayName.toLowerCase().includes(q) ||
        c.phoneDisplay.toLowerCase().includes(q)
      );
    });

  const directCount = chats.filter(c => !c.isGroup).length;
  const groupCount  = chats.filter(c =>  c.isGroup).length;
  const totalUnread = chats.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);

  const selectedChat = chats.find(c => c.remoteJid === selectedJid) ?? null;

  // Group messages by date for separators
  const messageGroups: { date: string; messages: EvolutionMessage[] }[] = [];
  for (const msg of messages) {
    const label = formatDateSeparator(toMs(msg.messageTimestamp));
    const last  = messageGroups[messageGroups.length - 1];
    if (last && last.date === label) last.messages.push(msg);
    else messageGroups.push({ date: label, messages: [msg] });
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--background)]">

      {/* ── LEFT PANEL: Chat list ─────────────────────────────────────────── */}
      <aside className="w-[340px] shrink-0 flex flex-col h-full border-r border-[var(--border)] bg-white">

        {/* Header */}
        <div className="px-4 pt-5 pb-3 border-b border-[var(--border)] shrink-0">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-[var(--foreground)]">Conversations</h1>
              {totalUnread > 0 && (
                <Badge
                  variant="destructive"
                  className="text-[10px] px-1.5 py-0.5 min-w-[20px] h-5 rounded-full flex items-center justify-center"
                >
                  {totalUnread > 99 ? "99+" : totalUnread}
                </Badge>
              )}
            </div>
            <Button
              id="chats-refresh-btn"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-[var(--muted-foreground)]"
              onClick={() => loadChats(true)}
              disabled={refreshingChats}
              aria-label="Refresh conversations"
            >
              <RefreshCw size={15} className={refreshingChats ? "animate-spin" : ""} />
            </Button>
          </div>

          {/* All / Direct / Groups tabs — same pill pattern as campaigns page */}
          <div
            className="flex items-center gap-0.5 bg-[var(--muted)] rounded-lg p-1 mb-3"
            role="tablist"
            aria-label="Filter conversations"
          >
            {(["all", "direct", "groups"] as const).map(tab => (
              <button
                key={tab}
                role="tab"
                aria-selected={chatTab === tab}
                onClick={() => setChatTab(tab)}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5",
                  "text-[11px] font-medium rounded-md capitalize transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                  chatTab === tab
                    ? "bg-[var(--card)] text-[var(--foreground)] shadow-sm"
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                )}
              >
                {tab === "all" && "All"}
                {tab === "direct" && (
                  <>
                    <MessageCircle size={11} />
                    Direct
                    {directCount > 0 && (
                      <span className={cn(
                        "text-[10px] tabular-nums px-1 rounded-full",
                        chatTab === "direct"
                          ? "bg-[var(--muted)] text-[var(--foreground)]"
                          : "text-[var(--muted-foreground)]"
                      )}>
                        {directCount}
                      </span>
                    )}
                  </>
                )}
                {tab === "groups" && (
                  <>
                    <Users size={11} />
                    Groups
                    {groupCount > 0 && (
                      <span className={cn(
                        "text-[10px] tabular-nums px-1 rounded-full",
                        chatTab === "groups"
                          ? "bg-[var(--muted)] text-[var(--foreground)]"
                          : "text-[var(--muted-foreground)]"
                      )}>
                        {groupCount}
                      </span>
                    )}
                  </>
                )}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
            />
            <Input
              id="chats-search"
              placeholder={
                chatTab === "groups"
                  ? "Search groups..."
                  : chatTab === "direct"
                  ? "Search contacts..."
                  : "Search conversations..."
              }
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 h-8 text-[13px]"
            />
          </div>
        </div>

        {/* Chat list body */}
        <div className="flex-1 overflow-y-auto" role="list">
          {chatsLoading ? (
            <ChatListSkeleton />
          ) : chatsError ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
              <WifiOff size={28} className="text-[var(--muted-foreground)]" strokeWidth={1.5} />
              <p className="text-[13px] font-medium">{chatsError}</p>
              <Button size="sm" variant="outline" onClick={() => loadChats(true)}>
                <RefreshCw size={12} className="mr-1.5" /> Retry
              </Button>
            </div>
          ) : filteredChats.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
              {searchQuery ? (
                <>
                  <Search size={28} className="text-[var(--muted-foreground)]" strokeWidth={1.5} />
                  <p className="text-[13px] font-medium">No results for &ldquo;{searchQuery}&rdquo;</p>
                </>
              ) : (
                <>
                  <Inbox size={28} className="text-[var(--muted-foreground)]" strokeWidth={1.5} />
                  <p className="text-[13px] font-medium">No conversations</p>
                </>
              )}
            </div>
          ) : (
            <>
              {filteredChats.map(chat => (
                <ChatListItem
                  key={chat.remoteJid}
                  chat={chat}
                  isActive={chat.remoteJid === selectedJid}
                  onClick={() => handleSelectChat(chat.remoteJid)}
                />
              ))}
              <p className="text-[11px] text-[var(--muted-foreground)] text-center py-4">
                {filteredChats.length} conversation{filteredChats.length !== 1 ? "s" : ""}
              </p>
            </>
          )}
        </div>
      </aside>

      {/* ── RIGHT PANEL: Messages ─────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[var(--background)]">
        {!selectedJid ? (
          <EmptyState
            icon={MessageCircle}
            title="Select a conversation"
            subtitle="Choose a conversation from the left to view messages and reply."
          />
        ) : (
          <>
            {/* Topbar */}
            <header className="h-[72px] shrink-0 flex items-center gap-4 px-6 bg-white/80 backdrop-blur-xl z-10 border-b border-black/[0.04] shadow-sm">
              {selectedChat && (() => {
                const name = safeName(selectedChat.displayName) || selectedChat.phoneDisplay || "Unknown";
                return (
                  <>
                    <Avatar name={name} size={38} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--foreground)] truncate leading-tight">
                        {name}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {selectedChat.isGroup ? (
                          <>
                            <Users size={10} className="text-[var(--muted-foreground)]" />
                            <span className="text-[11px] text-[var(--muted-foreground)]">Group</span>
                          </>
                        ) : selectedChat.phoneDisplay ? (
                          <>
                            <Phone size={10} className="text-[var(--muted-foreground)]" />
                            <span className="text-[11px] text-[var(--muted-foreground)] font-mono">
                              {selectedChat.phoneDisplay}
                            </span>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 ml-auto">
                      {(selectedChat.unreadCount ?? 0) > 0 && (
                        <Badge variant="destructive" className="text-[10px]">
                          {selectedChat.unreadCount} unread
                        </Badge>
                      )}
                      <Button
                        id="messages-refresh-btn"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-[var(--muted-foreground)]"
                        onClick={() => selectedJid && loadMessages(selectedJid)}
                        aria-label="Refresh messages"
                      >
                        <RefreshCw size={14} />
                      </Button>
                    </div>
                  </>
                );
              })()}
            </header>

            {/* Main Chat Area */}
            <div className="flex-1 flex flex-col min-h-0 relative bg-[#f4f3f1]">
              <div 
                className="absolute inset-0 z-0 opacity-[0.03] pointer-events-none" 
                style={{
                  backgroundImage: `url("data:image/svg+xml,%3Csvg width='20' height='20' viewBox='0 0 20 20' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='%23000000' fill-opacity='1' fill-rule='evenodd'%3E%3Ccircle cx='3' cy='3' r='1'/%3E%3C/g%3E%3C/svg%3E")`
                }}
              />
              
              {/* Messages Scrollable Container */}
              <div
                className="flex-1 overflow-y-auto z-10"
                aria-label="Message history"
              >
                <div className="max-w-4xl mx-auto px-4 py-8 space-y-3">
                  {msgsLoading && messages.length === 0 ? (
                    <MessageSkeleton />
                  ) : msgsError ? (
                    <EmptyState icon={WifiOff} title="Failed to load messages" subtitle={msgsError} />
                  ) : messages.length === 0 ? (
                    <EmptyState
                      icon={MessageCircle}
                      title="No messages yet"
                      subtitle="This conversation has no message history."
                    />
                  ) : (
                    messageGroups.map(group => (
                      <div key={group.date} className="flex flex-col gap-2">
                        <div className="flex items-center gap-3 my-4">
                          <div className="flex-1 h-px bg-[var(--border)]/50" />
                          <span className="text-[11px] font-medium text-[var(--muted-foreground)] px-2 shrink-0">
                            {group.date}
                          </span>
                          <div className="flex-1 h-px bg-[var(--border)]/50" />
                        </div>
                        {group.messages.map((msg, i) => (
                          <MessageBubble key={`${i}-${msg.key.id || msg.id}-${String(msg.key.fromMe)}`} msg={msg} />
                        ))}
                      </div>
                    ))
                  )}
                  <div ref={messagesEndRef} className="h-4" />
                </div>
              </div>

              {/* Anchored Floating Composer */}
              <div className="shrink-0 w-full max-w-4xl mx-auto px-4 pb-6 pt-2 z-10">
                <div className="w-full bg-white/90 backdrop-blur-xl rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.06)] border border-black/5 overflow-hidden flex flex-col relative transition-all focus-within:shadow-[0_8px_30px_rgb(0,0,0,0.12)] focus-within:border-black/10 focus-within:bg-white">
                  <div className="flex items-end relative">
                    <textarea
                      ref={composerRef}
                      id="chat-composer"
                      placeholder="Type a message…"
                      value={composerText}
                      onChange={e => setComposerText(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          handleSend();
                        }
                      }}
                      onInput={e => {
                        const el = e.currentTarget;
                        el.style.height = "auto";
                        el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
                      }}
                      rows={1}
                      disabled={sending}
                      className={cn(
                        "w-full resize-none bg-transparent border-none",
                        "pl-5 pr-14 py-4 text-[15px] text-[var(--foreground)]",
                        "placeholder:text-[var(--muted-foreground)]/70",
                        "focus-visible:outline-none",
                        "min-h-[56px] max-h-36 leading-relaxed"
                      )}
                    />
                    <div className="absolute right-2 bottom-2">
                      <Button
                        id="chat-send-btn"
                        onClick={handleSend}
                        disabled={!composerText.trim() || sending}
                        className={cn(
                          "h-10 w-10 rounded-xl p-0 flex items-center justify-center transition-all",
                          composerText.trim() ? "bg-[var(--primary)] text-white shadow-md hover:shadow-lg hover:scale-105 active:scale-95" : "bg-[var(--muted)] text-[var(--muted-foreground)] hover:bg-[var(--muted)] opacity-50"
                        )}
                        aria-label="Send message"
                      >
                        {sending
                          ? <Loader2 size={18} className="animate-spin" />
                          : <Send size={16} className={composerText.trim() ? "ml-0.5" : ""} />}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
