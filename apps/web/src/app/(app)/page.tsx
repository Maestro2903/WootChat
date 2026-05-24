"use client";

import { type ElementType, useEffect, useState } from "react";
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
  AlertCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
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

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, "success" | "warning" | "default" | "secondary" | "destructive" | "accent"> = {
    running: "accent",
    paused: "warning",
    draft: "secondary",
    completed: "success",
    failed: "destructive",
  };
  return (
    <Badge variant={map[status] || "secondary"} className="capitalize text-[11px] font-medium">
      {status === "running" && (
        <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-current animate-pulse-dot inline-block" />
      )}
      {status}
    </Badge>
  );
}

function MetricCard({
  label,
  value,
  icon: Icon,
  iconColor,
  iconBg,
}: {
  label: string;
  value: number;
  icon: ElementType;
  iconColor: string;
  iconBg: string;
}) {
  return (
    <div className="bg-[var(--card)] rounded-xl p-5 flex flex-col gap-3 shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
      <div
        className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ background: iconBg }}
        aria-hidden="true"
      >
        <Icon size={18} style={{ color: iconColor }} strokeWidth={2} />
      </div>
      <div>
        <p className="text-2xl font-bold text-[var(--foreground)] tabular-nums leading-tight">
          {new Intl.NumberFormat().format(value)}
        </p>
        <p className="text-[12px] font-medium text-[var(--muted-foreground)] mt-1">{label}</p>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [queueStats, setQueueStats] = useState<QueueStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchData = async () => {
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
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 60000); // reduced from 10s — prevents excess auth cookie writes
    return () => clearInterval(interval);
  }, []);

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

  const totalSent = campaigns.reduce((acc, c) => acc + (c.leadStats?.sent || 0), 0);
  const totalQueued = campaigns.reduce((acc, c) => acc + (c.leadStats?.queued || 0), 0);
  const totalFailed = campaigns.reduce((acc, c) => acc + (c.leadStats?.failed || 0), 0);
  const totalLeads = campaigns.reduce((acc, c) => acc + (c.leadStats?.total || c._count?.leads || 0), 0);

  const metrics = [
    { label: "Campaigns", value: campaigns.length, icon: Megaphone, iconColor: "#f05a3b", iconBg: "#fff3f0" },
    { label: "Total Leads", value: totalLeads, icon: Users, iconColor: "#2563eb", iconBg: "#dbeafe" },
    { label: "Sent", value: totalSent, icon: CheckCircle2, iconColor: "#16a34a", iconBg: "#dcfce7" },
    { label: "Queued", value: totalQueued + (queueStats?.delayed || 0), icon: Clock, iconColor: "#d97706", iconBg: "#fef3c7" },
    { label: "Failed", value: totalFailed, icon: XCircle, iconColor: "#dc2626", iconBg: "#fee2e2" },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 skeleton" />
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-24 skeleton" />)}
        </div>
        <div className="grid grid-cols-3 gap-6">
          <div className="col-span-2 h-64 skeleton" />
          <div className="h-64 skeleton" />
        </div>
      </div>
    );
  }

  return (
    <>
      <NewCampaignModal isOpen={showModal} onClose={() => setShowModal(false)} />
      <div className="space-y-8 animate-fade-in">
        {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">Dashboard</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">Operations overview · refreshes every 10s</p>
        </div>
        <Button onClick={() => setShowModal(true)} id="new-campaign-btn">
          <Plus size={16} className="mr-1.5" aria-hidden="true" />
          New Campaign
        </Button>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 stagger" role="list" aria-label="Key metrics">
        {metrics.map((metric) => (
          <div key={metric.label} role="listitem">
            <MetricCard {...metric} />
          </div>
        ))}
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Recent Campaigns Table */}
        <div className="lg:col-span-2">
          <div className="bg-[var(--card)] rounded-[20px] overflow-hidden shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
            <div className="flex items-center justify-between px-6 py-5 border-b border-[#e5e3df]/40">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Recent Campaigns</h2>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/campaigns" className="text-[var(--primary)] hover:text-[#d94e33] flex items-center gap-1 text-xs font-medium">
                  View all <ArrowRight size={12} aria-hidden="true" />
                </Link>
              </Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campaign</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Leads</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-12">
                      <div className="flex flex-col items-center gap-3">
                        <Megaphone size={32} className="text-[var(--border)]" />
                        <p className="text-sm text-[var(--muted-foreground)]">No campaigns yet</p>
                        <Button size="sm" onClick={() => setShowModal(true)}>
                          <Plus size={14} className="mr-1.5" aria-hidden="true" />
                          Create your first campaign
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  campaigns.slice(0, 5).map((campaign) => {
                    const total = campaign.leadStats?.total || campaign._count?.leads || 0;
                    const sent = campaign.leadStats?.sent || 0;
                    const progress = total > 0 ? Math.round((sent / total) * 100) : 0;
                    const isRenaming = editingId === campaign.id;
                    const isConfirmingDelete = confirmDeleteId === campaign.id;

                    return (
                      <TableRow key={campaign.id} className="group">
                        <TableCell>
                          <div className="flex items-center gap-2 max-w-[200px]">
                            {isRenaming ? (
                              <Input
                                className="h-7 text-sm font-medium w-full"
                                value={editName}
                                aria-label="Campaign name"
                                onChange={(e) => setEditName(e.target.value)}
                                onBlur={() => handleSaveRename(campaign.id)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") handleSaveRename(campaign.id);
                                  if (e.key === "Escape") setEditingId(null);
                                }}
                                autoFocus
                              />
                            ) : (
                              <button
                                aria-label={`Rename ${campaign.name}`}
                                onClick={() => { setEditingId(campaign.id); setEditName(campaign.name); }}
                                className="font-medium text-[var(--foreground)] hover:text-[var(--primary)] truncate text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[var(--primary)] rounded px-1 -ml-1 transition-colors"
                              >
                                {campaign.name}
                              </button>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={campaign.status} />
                        </TableCell>
                        <TableCell className="tabular-nums text-[var(--foreground)]">{new Intl.NumberFormat().format(total)}</TableCell>
                        <TableCell className="tabular-nums text-[var(--foreground)]">{new Intl.NumberFormat().format(sent)}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div
                              className="w-20 h-1.5 bg-[var(--muted)] rounded-full overflow-hidden"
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
                            <span className="text-xs text-[var(--muted-foreground)] tabular-nums">{progress}%</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon" asChild>
                              <Link href={`/campaigns/${campaign.id}`} aria-label={`Open ${campaign.name}`}>
                                <Edit2 size={14} />
                              </Link>
                            </Button>
                            {isConfirmingDelete ? (
                              <button
                                className="text-xs font-medium text-red-500 hover:text-[#b91c1c] px-2 py-1 rounded hover:bg-red-500/10 transition-colors"
                                onClick={() => handleDelete(campaign.id)}
                                disabled={actionLoading === campaign.id}
                                aria-label={`Confirm delete ${campaign.name}`}
                              >
                                {actionLoading === campaign.id ? <Loader2 size={12} className="animate-spin" /> : "Confirm?"}
                              </button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-[var(--muted-foreground)] hover:text-red-500 hover:bg-red-500/10"
                                disabled={actionLoading === campaign.id}
                                onClick={() => handleDelete(campaign.id)}
                                aria-label={`Delete ${campaign.name}`}
                              >
                                <Trash2 size={14} />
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

        {/* Queue Health Panel */}
        <div className="space-y-4">
          <div className="bg-[var(--card)] rounded-[20px] overflow-hidden shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
            <div className="px-6 py-5 border-b border-[#e5e3df]/40">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Queue Health</h2>
              <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">Real-time job status</p>
            </div>
            <div className="p-5 space-y-3">
              {[
                { label: "Waiting", value: queueStats?.waiting || 0, color: "#2563eb" },
                { label: "Active", value: queueStats?.active || 0, color: "#f05a3b", pulse: true },
                { label: "Delayed", value: queueStats?.delayed || 0, color: "#d97706" },
                { label: "Failed", value: queueStats?.failed || 0, color: "#dc2626" },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {item.pulse && item.value > 0 ? (
                      <span className="w-1.5 h-1.5 rounded-full animate-pulse-dot flex-shrink-0" style={{ background: item.color }} />
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: item.value > 0 ? item.color : "#e5e3df" }} />
                    )}
                    <span className="text-sm text-[var(--muted-foreground)]">{item.label}</span>
                  </div>
                  <span
                    className="text-sm font-semibold tabular-nums"
                    style={{ color: item.value > 0 ? item.color : "#6b6b6b" }}
                  >
                    {new Intl.NumberFormat().format(item.value)}
                  </span>
                </div>
              ))}
            </div>
            <div className="px-5 pb-5">
              <Button variant="outline" className="w-full text-xs" asChild>
                <Link href="/queue">View Queue Details</Link>
              </Button>
            </div>
          </div>

          <div className="bg-[var(--card)] rounded-[20px] p-6 shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
            <h3 className="text-sm font-semibold text-[var(--foreground)] mb-3">Quick Actions</h3>
            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start text-xs gap-2" onClick={() => setShowModal(true)}>
                <Plus size={14} aria-hidden="true" />
                New Campaign
              </Button>
              <Button variant="outline" className="w-full justify-start text-xs gap-2" asChild>
                <Link href="/leads">
                  <Users size={14} aria-hidden="true" />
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
