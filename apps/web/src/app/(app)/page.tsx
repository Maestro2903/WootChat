"use client";

import { type ElementType, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  getCampaigns,
  getQueueStats,
  deleteCampaign,
  updateCampaign,
  type Campaign,
  type QueueStats,
} from "@/lib/api";
import {
  Megaphone,
  Users,
  Send,
  Clock,
  XCircle,
  Trash2,
  Edit2,
  Loader2,
  Plus,
  ArrowRight,
  CheckCircle2,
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

// ─── Status Badge — exact Sequences pattern ───────────────────────────────────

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

// ─── Metric Card — exact Sequences MetricCard pattern ────────────────────────

function MetricCard({
  label,
  value,
  icon: Icon,
  iconColor,
  subLabel,
}: {
  label: string;
  value: number;
  icon: ElementType;
  iconColor: string;
  subLabel?: string;
}) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 flex flex-col justify-between min-h-[88px]">
      <div className="flex items-center gap-1.5">
        <Icon size={13} style={{ color: iconColor }} strokeWidth={2} />
        <span className="text-[12px] font-medium text-[#6B7280]">{label}</span>
      </div>
      <div className="mt-2">
        <span className="text-[26px] font-bold text-[var(--foreground)] leading-none tabular-nums">
          {new Intl.NumberFormat().format(value)}
        </span>
        {subLabel && (
          <span className="text-[12px] text-[#9CA3AF] ml-1.5">{subLabel}</span>
        )}
      </div>
    </div>
  );
}

// ─── Dashboard Page ───────────────────────────────────────────────────────────

export default function DashboardPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [queueStats, setQueueStats] = useState<QueueStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [campaignsRes, queueRes] = await Promise.all([
        getCampaigns().catch(() => ({ data: [] })),
        getQueueStats().catch(() => ({ data: null })),
      ]);
      setCampaigns((campaignsRes.data as Campaign[]) || []);
      setQueueStats(queueRes.data || null);
    } catch (err) {
      console.error("Failed to fetch dashboard data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => {
      if (!document.hidden) fetchData();
    }, 60000);
    const onVisibility = () => { if (!document.hidden) fetchData(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchData]);

  const handleDelete = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setActionLoading(id);
    setConfirmDeleteId(null);
    try {
      await deleteCampaign(id);
      await fetchData();
    } catch (err) {
      console.error("Failed to delete", err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveRename = async (id: string) => {
    if (!editName.trim()) {
      setEditingId(null);
      return;
    }
    setActionLoading(`rename-${id}`);
    try {
      await updateCampaign(id, { name: editName });
      await fetchData();
    } catch (err) {
      console.error("Failed to rename", err);
    } finally {
      setEditingId(null);
      setActionLoading(null);
    }
  };

  const totalSent   = useMemo(() => campaigns.reduce((acc, c) => acc + (c.leadStats?.sent   || 0), 0), [campaigns]);
  const totalQueued = useMemo(() => campaigns.reduce((acc, c) => acc + (c.leadStats?.queued  || 0), 0), [campaigns]);
  const totalFailed = useMemo(() => campaigns.reduce((acc, c) => acc + (c.leadStats?.failed  || 0), 0), [campaigns]);
  const totalLeads  = useMemo(() => campaigns.reduce((acc, c) => acc + (c.leadStats?.total   || c._count?.leads || 0), 0), [campaigns]);

  const metrics = useMemo(() => [
    { label: "Sequences",   value: campaigns.length,                              icon: Megaphone,    iconColor: "#f05a3b", subLabel: "total"    },
    { label: "Total Leads", value: totalLeads,                                    icon: Users,        iconColor: "#2563eb", subLabel: "contacts" },
    { label: "Sent",        value: totalSent,                                     icon: CheckCircle2, iconColor: "#16a34a", subLabel: "messages" },
    { label: "Queued",      value: totalQueued + (queueStats?.delayed || 0),      icon: Clock,        iconColor: "#d97706", subLabel: "pending"  },
    { label: "Failed",      value: totalFailed,                                   icon: XCircle,      iconColor: "#dc2626", subLabel: "errors"   },
  ], [campaigns, totalLeads, totalSent, totalQueued, totalFailed, queueStats]);

  // ── Loading skeleton ───────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="page-content-padded max-w-none space-y-6">
        <div className="h-7 w-40 skeleton rounded-[6px]" />
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-[88px] skeleton rounded-[6px]" />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-5">
          <div className="col-span-2 h-72 skeleton rounded-[6px]" />
          <div className="h-72 skeleton rounded-[6px]" />
        </div>
      </div>
    );
  }

  return (
    <>
      <NewCampaignModal isOpen={showModal} onClose={() => setShowModal(false)} />
      <div className="page-content-padded max-w-none space-y-6 animate-fade-in">

        {/* ── Page Header — matches Sequences ── */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-[20px] font-bold text-[var(--foreground)]">Dashboard</h1>
            <p className="text-[12.5px] text-[#6B7280] mt-0.5">Operations overview · refreshes every minute</p>
          </div>
          <Button onClick={() => setShowModal(true)} id="new-campaign-btn" className="h-9 text-[13px]">
            <Plus size={14} className="mr-1.5" aria-hidden="true" />
            New Sequence
          </Button>
        </div>

        {/* ── Metric Cards — matches Sequences MetricCard ── */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3" role="list" aria-label="Key metrics">
          {metrics.map((metric) => (
            <div key={metric.label} role="listitem">
              <MetricCard {...metric} />
            </div>
          ))}
        </div>

        {/* ── Main Grid ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* Recent Sequences Table */}
          <div className="lg:col-span-2">
            <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB]">
                <h2 className="text-[13px] font-semibold text-[var(--foreground)]">Recent Sequences</h2>
                <Button variant="ghost" size="sm" asChild>
                  <Link
                    href="/campaigns"
                    className="text-[var(--primary)] hover:text-[#d94e33] flex items-center gap-1 text-[12px] font-medium"
                  >
                    View all <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                </Button>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#FAFAFA] border-b border-[#E5E7EB] hover:bg-[#FAFAFA]">
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5 pl-4">Sequence</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Status</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Leads</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Sent</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Progress</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5 text-right pr-4">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-14 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <Megaphone size={20} className="text-[#D1D5DB]" />
                          <p className="text-[13px] text-[#6B7280]">No sequences yet</p>
                          <Button
                            size="sm"
                            className="h-8 text-[12.5px] mt-1"
                            onClick={() => setShowModal(true)}
                          >
                            <Plus size={13} className="mr-1.5" aria-hidden="true" />
                            Create sequence
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    campaigns.slice(0, 5).map((campaign) => {
                      const total    = campaign.leadStats?.total || campaign._count?.leads || 0;
                      const sent     = campaign.leadStats?.sent  || 0;
                      const progress = total > 0 ? Math.round((sent / total) * 100) : 0;
                      const isRenaming        = editingId === campaign.id;
                      const isConfirmingDelete = confirmDeleteId === campaign.id;

                      return (
                        <TableRow
                          key={campaign.id}
                          className="group/row border-b border-[#F3F4F6] hover:bg-[#FAFAFA] transition-colors cursor-pointer"
                          onClick={(e) => {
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
                                  aria-label="Sequence name"
                                  onChange={(e) => setEditName(e.target.value)}
                                  onBlur={() => handleSaveRename(campaign.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleSaveRename(campaign.id);
                                    if (e.key === "Escape") setEditingId(null);
                                  }}
                                  autoFocus
                                  onClick={(e) => e.stopPropagation()}
                                />
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <Link
                                    href={`/campaigns/${campaign.id}`}
                                    className="text-[13px] font-semibold text-[var(--foreground)] hover:text-[var(--primary)] transition-colors truncate max-w-[180px]"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {campaign.name}
                                  </Link>
                                  <button
                                    aria-label="Rename"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingId(campaign.id);
                                      setEditName(campaign.name);
                                    }}
                                    className="opacity-0 group-hover/row:opacity-100 rounded p-0.5 text-[#9CA3AF] hover:text-[var(--foreground)] hover:bg-[#F3F4F6] transition-all"
                                  >
                                    <Edit2 size={11} />
                                  </button>
                                </div>
                              )}
                              <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                                {total === 0
                                  ? "0 recipients"
                                  : `${new Intl.NumberFormat().format(total)} recipients`}
                              </p>
                            </div>
                          </TableCell>

                          {/* Status */}
                          <TableCell className="py-3">
                            <StatusBadge status={campaign.status} />
                          </TableCell>

                          {/* Leads */}
                          <TableCell className="py-3">
                            <span className="text-[12.5px] text-[#6B7280] tabular-nums">
                              {new Intl.NumberFormat().format(total)}
                            </span>
                          </TableCell>

                          {/* Sent */}
                          <TableCell className="py-3">
                            <span className="text-[12.5px] text-[#6B7280] tabular-nums">
                              {new Intl.NumberFormat().format(sent)}
                            </span>
                          </TableCell>

                          {/* Progress */}
                          <TableCell className="py-3">
                            <div className="flex items-center gap-2">
                              <div
                                className="w-20 h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden"
                                role="progressbar"
                                aria-valuenow={progress}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`${progress}% sent`}
                              >
                                <div
                                  className="h-full bg-[var(--primary)] rounded-full transition-all"
                                  style={{ width: `${progress}%` }}
                                />
                              </div>
                              <span className="text-[11px] text-[#9CA3AF] tabular-nums">{progress}%</span>
                            </div>
                          </TableCell>

                          {/* Actions */}
                          <TableCell className="py-3 pr-3">
                            <div
                              className="flex items-center justify-end gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {isConfirmingDelete ? (
                                <button
                                  className="text-[11px] font-medium text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 transition-colors whitespace-nowrap"
                                  onClick={() => handleDelete(campaign.id)}
                                  disabled={actionLoading === campaign.id}
                                  aria-label={`Confirm delete ${campaign.name}`}
                                >
                                  {actionLoading === campaign.id ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    "Confirm?"
                                  )}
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
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Right panel */}
          <div className="space-y-4">

            {/* Queue Health */}
            <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E5E7EB]">
                <h2 className="text-[13px] font-semibold text-[var(--foreground)]">Queue Health</h2>
                <p className="text-[11px] text-[#9CA3AF] mt-0.5">Real-time job status</p>
              </div>
              <div className="p-4 space-y-3">
                {[
                  { label: "Waiting", value: queueStats?.waiting || 0, color: "#2563eb" },
                  { label: "Active",  value: queueStats?.active  || 0, color: "#f05a3b", pulse: true },
                  { label: "Delayed", value: queueStats?.delayed || 0, color: "#d97706" },
                  { label: "Failed",  value: queueStats?.failed  || 0, color: "#dc2626" },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {item.pulse && item.value > 0 ? (
                        <span
                          className="w-1.5 h-1.5 rounded-full animate-pulse-dot flex-shrink-0"
                          style={{ background: item.color }}
                        />
                      ) : (
                        <span
                          className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                          style={{ background: item.value > 0 ? item.color : "#E5E7EB" }}
                        />
                      )}
                      <span className="text-[12.5px] text-[#6B7280]">{item.label}</span>
                    </div>
                    <span
                      className="text-[12.5px] font-semibold tabular-nums"
                      style={{ color: item.value > 0 ? item.color : "#9CA3AF" }}
                    >
                      {new Intl.NumberFormat().format(item.value)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="px-4 pb-4">
                <Button variant="outline" className="w-full text-[12.5px] h-8 rounded-[5px]" asChild>
                  <Link href="/queue">View Queue Details</Link>
                </Button>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="border border-[#E5E7EB] rounded-[6px] p-4">
              <h3 className="text-[13px] font-semibold text-[var(--foreground)] mb-3">Quick Actions</h3>
              <div className="space-y-2">
                <Button
                  variant="outline"
                  className="w-full justify-start text-[12.5px] h-8 rounded-[5px] gap-2"
                  onClick={() => setShowModal(true)}
                >
                  <Plus size={13} aria-hidden="true" />
                  New Sequence
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start text-[12.5px] h-8 rounded-[5px] gap-2"
                  asChild
                >
                  <Link href="/leads">
                    <Users size={13} aria-hidden="true" />
                    Manage Leads
                  </Link>
                </Button>
              </div>
            </div>
          </div>

        </div>
      </div>
    </>
  );
}
