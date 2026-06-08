"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getCampaigns, deleteCampaign, updateCampaign, type Campaign } from "@/lib/api";
import { getBrowserClient } from "@/utils/supabase/browser-singleton";
import {
  Trash2,
  Edit2,
  Loader2,
  Plus,
  Search,
  Megaphone,
  Info,
  TrendingUp,
  Reply,
  Send,
  Zap,
  ArrowUpDown,
  ArrowDown,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { NewCampaignModal } from "@/components/NewCampaignModal";

// ─── Helpers ────────────────────────────────────────────────────────────────────

function relativeTime(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? "s" : ""} ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? "s" : ""} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day${diffDays !== 1 ? "s" : ""} ago`;
}

function getCurrentState(campaign: Campaign): string {
  const pending = campaign.leadStats?.pending ?? 0;
  switch (campaign.status) {
    case "running":   return pending > 0 ? `Sending to ${pending} leads` : "Running";
    case "paused":    return "Paused";
    case "completed": return "Completed";
    case "failed":    return `${campaign.leadStats?.failed ?? 0} failed`;
    default:          return "Not started yet";
  }
}

// ─── Status Badge ────────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    running:   "bg-emerald-50 text-emerald-700 border border-emerald-200",
    paused:    "bg-blue-50   text-blue-700   border border-blue-200",
    draft:     "bg-amber-50  text-amber-700  border border-amber-200",
    completed: "bg-gray-100  text-gray-600   border border-gray-200",
    failed:    "bg-red-50    text-red-600    border border-red-200",
  };
  const cls = styles[status] || styles.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] text-[11px] font-semibold capitalize ${cls}`}>
      {status === "running" && (
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse-dot" />
      )}
      {status}
    </span>
  );
}

// ─── Progress Bar ────────────────────────────────────────────────────────────────

function ProgressBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="w-28 h-1.5 bg-[#e5e7eb] rounded-full overflow-hidden flex-shrink-0">
        <div
          className="h-full bg-[var(--primary)] rounded-full transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Metric Card (top section) ────────────────────────────────────────────────

function MetricCard({
  icon: Icon,
  iconColor,
  label,
  value,
  subLabel,
  linkLabel,
  linkHref,
}: {
  icon: React.ElementType;
  iconColor: string;
  label: string;
  value: number;
  subLabel: string;
  linkLabel?: string;
  linkHref?: string;
}) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 flex flex-col justify-between min-h-[88px]">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-1.5">
          <Icon size={13} style={{ color: iconColor }} strokeWidth={2} />
          <span className="text-[12px] font-medium text-[#6B7280]">{label}</span>
        </div>
        {linkLabel && linkHref && (
          <Link href={linkHref} className="text-[11px] text-[#4F9CF9] hover:text-[#2563EB] font-medium transition-colors">
            {linkLabel}
          </Link>
        )}
      </div>
      <div className="mt-2">
        <span className="text-[26px] font-bold text-[var(--foreground)] leading-none tabular-nums">{value}</span>
        <span className="text-[12px] text-[#9CA3AF] ml-1.5">{subLabel}</span>
      </div>
    </div>
  );
}

// ─── Sequences Health Card ─────────────────────────────────────────────────────

function HealthCard({ replyRate, totalSent }: { replyRate: number; totalSent: number }) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 flex flex-col h-full">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[12px] font-medium text-[#6B7280]">Sequences health</span>
        <Info size={13} className="text-[#D1D5DB]" />
      </div>

      {totalSent === 0 ? (
        /* Good health — no issues */
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center py-2">
          {/* Envelope illustration SVG */}
          <svg width="68" height="56" viewBox="0 0 68 56" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="4" y="14" width="60" height="38" rx="3" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="1.5"/>
            <path d="M4 17L34 36L64 17" stroke="#BFDBFE" strokeWidth="1.5" strokeLinejoin="round"/>
            <path d="M4 52L26 34" stroke="#BFDBFE" strokeWidth="1.5"/>
            <path d="M64 52L42 34" stroke="#BFDBFE" strokeWidth="1.5"/>
            <circle cx="54" cy="10" r="9" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="1.5"/>
            <path d="M50 10L52.5 12.5L58 7" stroke="#60A5FA" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <div>
            <p className="text-[12.5px] font-semibold text-[var(--foreground)] mt-1">Your sequences are in good shape</p>
            <p className="text-[11px] text-[#9CA3AF] mt-0.5 leading-relaxed max-w-[160px]">
              No problems detected. We'll alert you here if anything needs your attention.
            </p>
          </div>
        </div>
      ) : (
        /* Has activity — show reply rate */
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center py-2">
          <div className="text-[32px] font-bold text-[var(--foreground)] tabular-nums leading-none">
            {replyRate}%
          </div>
          <p className="text-[11px] text-[#9CA3AF]">Overall reply rate</p>
          <div className="w-full bg-[#E5E7EB] rounded-full h-1.5 overflow-hidden">
            <div
              className="h-full bg-[var(--primary)] rounded-full transition-all"
              style={{ width: `${Math.min(replyRate, 100)}%` }}
            />
          </div>
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-[3px] ${
            replyRate >= 10 ? "bg-emerald-50 text-emerald-700" :
            replyRate >= 5  ? "bg-amber-50  text-amber-700"  :
                              "bg-red-50    text-red-600"
          }`}>
            {replyRate >= 10 ? "Good" : replyRate >= 5 ? "Average" : "Low"}
          </span>
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

const STATUS_FILTERS = ["all", "running", "draft", "paused", "completed", "failed"] as const;
type StatusFilter = typeof STATUS_FILTERS[number];

export default function SequencesPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const res = await getCampaigns().catch(() => ({ data: [] }));
      setCampaigns((res.data as Campaign[]) || []);
    } catch (err) {
      console.error("Failed to fetch sequences:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const supabase = getBrowserClient();
    let debounceTimer: ReturnType<typeof setTimeout>;
    const debouncedFetch = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => { if (!document.hidden) fetchData(); }, 300);
    };
    const channel = supabase
      .channel("sequences-list")
      .on("postgres_changes", { event: "*", schema: "public", table: "campaigns" }, debouncedFetch)
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, debouncedFetch)
      .subscribe();
    return () => { clearTimeout(debounceTimer); supabase.removeChannel(channel); };
  }, [fetchData]);

  const handleDelete = async (id: string) => {
    if (confirmDeleteId !== id) { setConfirmDeleteId(id); return; }
    setActionLoading(id);
    setConfirmDeleteId(null);
    try {
      await deleteCampaign(id);
      await fetchData();
    } catch (err) { console.error("Failed to delete", err); }
    finally { setActionLoading(null); }
  };

  const handleSaveRename = async (id: string) => {
    if (!editName.trim()) { setEditingId(null); return; }
    setActionLoading(`rename-${id}`);
    try {
      await updateCampaign(id, { name: editName });
      await fetchData();
    } catch (err) { console.error("Failed to rename", err); }
    finally { setEditingId(null); setActionLoading(null); }
  };

  // ─── Metrics ──────────────────────────────────────────────────────────────
  const activeCount    = useMemo(() => campaigns.filter(c => c.status === "running").length, [campaigns]);
  const repliedTotal   = useMemo(() => campaigns.reduce((s, c) => s + (c.leadStats?.replied ?? 0), 0), [campaigns]);
  const sentTotal      = useMemo(() => campaigns.reduce((s, c) => s + (c.leadStats?.sent ?? 0), 0), [campaigns]);
  const scheduledCount = useMemo(() => campaigns.filter(c => c.status === "draft" || c.status === "paused").length, [campaigns]);
  const healthRate     = useMemo(() => sentTotal > 0 ? Math.round((repliedTotal / sentTotal) * 100) : 0, [sentTotal, repliedTotal]);

  const filteredCampaigns = useMemo(() => campaigns.filter((c) => {
    const matchSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchStatus = statusFilter === "all" || c.status === statusFilter;
    return matchSearch && matchStatus;
  }), [campaigns, searchQuery, statusFilter]);

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <>
      <NewCampaignModal isOpen={showModal} onClose={() => setShowModal(false)} />

      {/* ── Top-level flex: SequencesSidebar + main area ── */}
      <div className="flex h-full overflow-hidden full-bleed">

        {/* Main content */}
        <div className="flex-1 overflow-y-auto bg-white">
          <div className="px-8 py-7">

            {/* ── Page Header ── */}
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-[20px] font-bold text-[var(--foreground)]">Sequences</h1>
              <Button onClick={() => setShowModal(true)} id="sequences-new-btn" className="h-9 text-[13px]">
                <Plus size={14} className="mr-1.5" />
                New sequence
              </Button>
            </div>

            {/* ── Metric Cards Grid ── */}
            <div className="grid grid-cols-4 gap-3 mb-6">
              <MetricCard
                icon={TrendingUp}
                iconColor="#10B981"
                label="Active"
                value={activeCount}
                subLabel="sequences"
                linkLabel="View"
                linkHref="/campaigns"
              />
              <MetricCard
                icon={Reply}
                iconColor="#6366F1"
                label="Replies"
                value={repliedTotal}
                subLabel="unread"
                linkLabel="Go to replies"
                linkHref="/campaigns/replies"
              />
              <MetricCard
                icon={Send}
                iconColor="#3B82F6"
                label="Sent today"
                value={sentTotal}
                subLabel="messages"
              />
              <MetricCard
                icon={Zap}
                iconColor="#F59E0B"
                label="Scheduled"
                value={scheduledCount}
                subLabel="sequences"
                linkLabel="Go to queue"
                linkHref="/campaigns/queue"
              />
            </div>

            {/* ── Empty state (no sequences at all) ── */}
            {!loading && campaigns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-5">
                <svg width="80" height="66" viewBox="0 0 80 66" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <rect x="4" y="16" width="72" height="46" rx="4" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="2"/>
                  <path d="M4 20L40 44L76 20" stroke="#BFDBFE" strokeWidth="2" strokeLinejoin="round"/>
                  <path d="M4 62L32 40" stroke="#BFDBFE" strokeWidth="1.5"/>
                  <path d="M76 62L48 40" stroke="#BFDBFE" strokeWidth="1.5"/>
                  <circle cx="62" cy="10" r="8" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="1.5"/>
                  <path d="M58.5 10L61 12.5L65.5 7" stroke="#60A5FA" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                <div className="text-center space-y-1.5">
                  <h2 className="text-[15px] font-semibold text-[var(--foreground)]">Start saving sequences</h2>
                  <p className="text-[12.5px] text-[#6B7280] max-w-xs leading-relaxed">
                    Create your first outreach sequence to start engaging leads on WhatsApp at scale.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Button onClick={() => setShowModal(true)} className="h-9 text-[13px]" id="sequences-empty-create">
                    <Plus size={13} className="mr-1.5" />
                    Create sequence
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {/* ── Toolbar ── */}
                <div className="flex items-center gap-3 mb-4">
                  <span className="text-[13px] font-medium text-[#6B7280]">
                    {filteredCampaigns.length} sequence{filteredCampaigns.length !== 1 ? "s" : ""}
                  </span>

                  <div className="relative">
                    <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                    <Input
                      id="sequences-search"
                      placeholder="Search sequences"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="pl-8 h-8 text-[12.5px] w-52 border-[#E5E7EB]"
                      aria-label="Search sequences"
                    />
                  </div>

                  {/* Status filter tabs */}
                  <div
                    className="flex items-center gap-0.5 border border-[#E5E7EB] rounded-[5px] p-0.5 bg-white"
                    role="tablist"
                    aria-label="Filter by status"
                  >
                    {STATUS_FILTERS.map(s => (
                      <button
                        key={s}
                        role="tab"
                        aria-selected={statusFilter === s}
                        onClick={() => setStatusFilter(s)}
                        className={`px-2.5 py-1 text-[11.5px] font-medium rounded-[3px] capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
                          statusFilter === s
                            ? "bg-[#F3F4F6] text-[var(--foreground)]"
                            : "text-[#6B7280] hover:text-[var(--foreground)] hover:bg-[#F9FAFB]"
                        }`}
                      >
                        {s === "all" ? "Status" : s}
                      </button>
                    ))}
                  </div>
                </div>

                {/* ── Table ── */}
                <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-[#FAFAFA] border-b border-[#E5E7EB] hover:bg-[#FAFAFA]">
                        <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5 pl-4">
                          <span className="inline-flex items-center gap-1">Name <ArrowUpDown size={10} className="opacity-50" /></span>
                        </TableHead>
                        <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">
                          <span className="inline-flex items-center gap-1">Status <ArrowUpDown size={10} className="opacity-50" /></span>
                        </TableHead>
                        <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">
                          <span className="inline-flex items-center gap-1">Current state <Info size={10} className="opacity-50" /></span>
                        </TableHead>
                        <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">
                          <span className="inline-flex items-center gap-1">Created <ArrowDown size={10} className="opacity-50" /></span>
                        </TableHead>
                        <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">
                          Progression
                        </TableHead>
                        <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">
                          Performance
                        </TableHead>
                        <TableHead className="w-10" />
                      </TableRow>
                    </TableHeader>

                    {loading ? (
                      <TableBody>
                        {[...Array(3)].map((_, i) => (
                          <TableRow key={i} className="border-b border-[#F3F4F6]">
                            {[...Array(7)].map((_, j) => (
                              <TableCell key={j} className="py-4">
                                <div className="h-3 bg-[#F3F4F6] rounded animate-pulse w-24" />
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    ) : filteredCampaigns.length === 0 ? (
                      <TableBody>
                        <TableRow>
                          <TableCell colSpan={7} className="py-14 text-center">
                            <div className="flex flex-col items-center gap-2">
                              <Search size={20} className="text-[#D1D5DB]" />
                              <p className="text-[13px] text-[#6B7280]">No sequences match your search</p>
                            </div>
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    ) : (
                      <TableBody>
                        {filteredCampaigns.map(campaign => {
                          const total   = campaign.leadStats?.total   ?? campaign._count?.leads ?? 0;
                          const sent    = campaign.leadStats?.sent    ?? 0;
                          const replied = campaign.leadStats?.replied ?? 0;
                          const replyRate = sent > 0 ? Math.round((replied / sent) * 100) : null;
                          const isRenaming        = editingId === campaign.id;
                          const isConfirmingDelete = confirmDeleteId === campaign.id;

                          return (
                            <TableRow
                              key={campaign.id}
                              className="group/row border-b border-[#F3F4F6] cursor-pointer hover:bg-[#FAFAFA] transition-colors"
                              onClick={e => {
                                if ((e.target as HTMLElement).closest("button,input,a")) return;
                                window.location.href = `/campaigns/${campaign.id}`;
                              }}
                            >
                              {/* Name */}
                              <TableCell className="py-3 pl-4">
                                <div className="min-w-0">
                                  {isRenaming ? (
                                    <Input
                                      className="h-7 text-[12.5px] font-medium w-48"
                                      value={editName}
                                      onChange={e => setEditName(e.target.value)}
                                      onBlur={() => handleSaveRename(campaign.id)}
                                      onKeyDown={e => {
                                        if (e.key === "Enter") handleSaveRename(campaign.id);
                                        if (e.key === "Escape") setEditingId(null);
                                      }}
                                      autoFocus
                                      onClick={e => e.stopPropagation()}
                                    />
                                  ) : (
                                    <div className="flex items-center gap-1.5">
                                      <Link
                                        href={`/campaigns/${campaign.id}`}
                                        className="text-[13px] font-semibold text-[var(--foreground)] hover:text-[var(--primary)] transition-colors truncate max-w-[200px]"
                                        onClick={e => e.stopPropagation()}
                                      >
                                        {campaign.name}
                                      </Link>
                                      <button
                                        aria-label="Rename"
                                        onClick={e => { e.stopPropagation(); setEditingId(campaign.id); setEditName(campaign.name); }}
                                        className="opacity-0 group-hover/row:opacity-100 rounded p-0.5 text-[#9CA3AF] hover:text-[var(--foreground)] hover:bg-[#F3F4F6] transition-all"
                                      >
                                        <Edit2 size={11} />
                                      </button>
                                    </div>
                                  )}
                                  <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                                    {total === 0 ? "0 recipients" : `${new Intl.NumberFormat().format(total)} recipients`}
                                  </p>
                                </div>
                              </TableCell>

                              {/* Status */}
                              <TableCell className="py-3">
                                <StatusBadge status={campaign.status} />
                              </TableCell>

                              {/* Current state */}
                              <TableCell className="py-3">
                                <span className="text-[12.5px] text-[#6B7280]">{getCurrentState(campaign)}</span>
                              </TableCell>

                              {/* Created */}
                              <TableCell className="py-3">
                                <span className="text-[12.5px] text-[#6B7280]">{relativeTime(campaign.createdAt)}</span>
                              </TableCell>

                              {/* Progression */}
                              <TableCell className="py-3">
                                <ProgressBar value={sent} max={total || 1} />
                              </TableCell>

                              {/* Performance */}
                              <TableCell className="py-3">
                                {replyRate !== null ? (
                                  <span className={`text-[12.5px] font-semibold tabular-nums ${
                                    replyRate >= 10 ? "text-emerald-600" :
                                    replyRate >= 5  ? "text-amber-600"  : "text-[#9CA3AF]"
                                  }`}>
                                    {replyRate}%
                                  </span>
                                ) : (
                                  <span className="text-[12.5px] text-[#D1D5DB]">—</span>
                                )}
                              </TableCell>

                              {/* Actions */}
                              <TableCell className="py-3 pr-3">
                                <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                                  {isConfirmingDelete ? (
                                    <button
                                      className="text-[11px] font-medium text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 transition-colors whitespace-nowrap"
                                      onClick={() => handleDelete(campaign.id)}
                                      disabled={actionLoading === campaign.id}
                                    >
                                      {actionLoading === campaign.id
                                        ? <Loader2 size={12} className="animate-spin" />
                                        : "Confirm?"}
                                    </button>
                                  ) : (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="opacity-0 group-hover/row:opacity-100 transition-opacity h-7 w-7 text-[#9CA3AF] hover:text-red-500 hover:bg-red-50"
                                      disabled={actionLoading === campaign.id}
                                      onClick={() => handleDelete(campaign.id)}
                                      aria-label={`Delete ${campaign.name}`}
                                    >
                                      <Trash2 size={13} />
                                    </Button>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    )}
                  </Table>
                </div>

                {filteredCampaigns.length > 0 && (
                  <p className="text-[11.5px] text-[#9CA3AF] mt-3">
                    Showing {filteredCampaigns.length} of {campaigns.length} sequences
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
