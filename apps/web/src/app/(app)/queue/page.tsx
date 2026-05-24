"use client";

import { useEffect, useState } from "react";
import { getQueueStats, getFailedJobs, retryJob, type QueueStats, type FailedJob } from "@/lib/api";
import { RefreshCw, Loader2, AlertCircle, CheckCircle2, Clock, Activity, Zap } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";

function PipelineCard({
  label,
  value,
  color,
  bgColor,
  pulse,
}: {
  label: string;
  value: number;
  color: string;
  bgColor: string;
  pulse?: boolean;
}) {
  return (
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 text-center">
      <p
        className="text-3xl font-bold tabular-nums"
        style={{ color: value > 0 ? color : "#6b6b6b" }}
      >
        {new Intl.NumberFormat().format(value)}
      </p>
      <div className="flex items-center justify-center gap-1.5 mt-1.5">
        {pulse && value > 0 && (
          <span
            className="w-1.5 h-1.5 rounded-full animate-pulse-dot"
            style={{ background: color }}
            aria-hidden="true"
          />
        )}
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">{label}</p>
      </div>
    </div>
  );
}

export default function QueueMonitorPage() {
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [failedJobs, setFailedJobs] = useState<FailedJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState(new Date());

  const fetchData = async () => {
    try {
      const [statsRes, failedRes] = await Promise.all([
        getQueueStats(),
        getFailedJobs(),
      ]);
      setStats(statsRes.data);
      setFailedJobs(failedRes.data);
      setLastRefresh(new Date());
    } catch (err) {
      console.error("Failed to fetch queue data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000); // reduced from 5s
    return () => clearInterval(interval);
  }, []);

  const handleRetry = async (jobId: string) => {
    setRetrying(jobId);
    try {
      await retryJob(jobId);
      await fetchData();
    } catch (err) {
      console.error("Retry failed:", err);
    } finally {
      setRetrying(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 skeleton" />
        <div className="grid grid-cols-5 gap-4">
          {[1,2,3,4,5].map((i) => <div key={i} className="h-24 skeleton" />)}
        </div>
        <div className="h-64 skeleton" />
      </div>
    );
  }

  const totalCompleted = stats?.completed || 0;
  const totalFailed = stats?.failed || 0;
  const successRate =
    totalCompleted + totalFailed > 0
      ? Math.round((totalCompleted / (totalCompleted + totalFailed)) * 100)
      : null;

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">Queue Monitor</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            Real-time message processing · Last updated{" "}
            {new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" }).format(lastRefresh)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#16a34a] animate-pulse-dot" aria-hidden="true" />
            Live · 5s
          </span>
        </div>
      </div>

      {/* Pipeline cards */}
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)] mb-3">Pipeline</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 stagger" role="list" aria-label="Queue pipeline">
          {[
            { label: "Waiting", value: stats?.waiting || 0, color: "#2563eb", bgColor: "#dbeafe" },
            { label: "Delayed", value: stats?.delayed || 0, color: "#d97706", bgColor: "#fef3c7" },
            { label: "Active", value: stats?.active || 0, color: "#f05a3b", bgColor: "#fff3f0", pulse: true },
            { label: "Completed", value: stats?.completed || 0, color: "#16a34a", bgColor: "#dcfce7" },
            { label: "Failed", value: stats?.failed || 0, color: "#dc2626", bgColor: "#fee2e2" },
          ].map((item) => (
            <div key={item.label} role="listitem">
              <PipelineCard {...item} />
            </div>
          ))}
        </div>
      </div>

      {/* Summary row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-[var(--muted)] flex items-center justify-center" aria-hidden="true">
            <Activity size={18} className="text-[var(--muted-foreground)]" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">Total Tracked</p>
            <p className="text-2xl font-bold text-[var(--foreground)] tabular-nums">
              {new Intl.NumberFormat().format((stats?.waiting || 0) + (stats?.active || 0) + (stats?.completed || 0) + (stats?.failed || 0) + (stats?.delayed || 0))}
            </p>
          </div>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-lg bg-[#dcfce7] flex items-center justify-center" aria-hidden="true">
            <CheckCircle2 size={18} className="text-[#16a34a]" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">Success Rate</p>
            <p className="text-2xl font-bold text-[var(--foreground)] tabular-nums">
              {successRate !== null ? `${successRate}%` : "—"}
            </p>
          </div>
        </div>

        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 flex items-center gap-4">
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center"
            style={{ background: stats?.paused ? "#fee2e2" : "#dcfce7" }}
            aria-hidden="true"
          >
            <Zap size={18} style={{ color: stats?.paused ? "#dc2626" : "#16a34a" }} />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">Queue Status</p>
            <p className="text-xl font-bold" style={{ color: stats?.paused ? "#dc2626" : "#16a34a" }}>
              {stats?.paused ? "Paused" : "Running"}
            </p>
          </div>
        </div>
      </div>

      {/* Failed Jobs */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">
            Failed Jobs
            {failedJobs.length > 0 && (
              <Badge variant="destructive" className="ml-2 text-[10px]">
                {failedJobs.length}
              </Badge>
            )}
          </h2>
        </div>

        {failedJobs.length === 0 ? (
          <div className="bg-[var(--card)] border border-dashed border-[var(--border)] rounded-xl p-12 text-center">
            <CheckCircle2 size={32} className="text-[#16a34a] mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--foreground)]">No failed jobs</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">The queue is healthy</p>
          </div>
        ) : (
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job ID</TableHead>
                  <TableHead>Business</TableHead>
                  <TableHead>Error</TableHead>
                  <TableHead>Attempts</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {failedJobs.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell className="font-mono text-xs text-[var(--muted-foreground)]">
                      {job.id?.substring(0, 10)}…
                    </TableCell>
                    <TableCell className="font-medium text-[var(--foreground)]">
                      {(job.data as { businessName?: string })?.businessName || "—"}
                    </TableCell>
                    <TableCell className="max-w-[260px]">
                      <span
                        className="text-xs text-red-500 truncate block"
                        title={job.failedReason}
                      >
                        {job.failedReason}
                      </span>
                    </TableCell>
                    <TableCell className="tabular-nums text-sm text-[var(--muted-foreground)]">
                      {job.attemptsMade}
                    </TableCell>
                    <TableCell className="text-xs text-[var(--muted-foreground)]">
                      {new Intl.DateTimeFormat("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      }).format(new Date(job.timestamp))}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRetry(job.id)}
                        disabled={retrying === job.id}
                        aria-label={`Retry job ${job.id}`}
                        className="text-xs"
                      >
                        {retrying === job.id ? (
                          <Loader2 size={12} className="mr-1.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw size={12} className="mr-1.5" aria-hidden="true" />
                        )}
                        Retry
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
