"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  XCircle,
  Reply,
  Play,
  Pause,
  RefreshCw,
  Loader2,
} from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { Button } from "@/components/ui/Button";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type LeadStatus =
  | "pending"
  | "queued"
  | "sending"
  | "sent"
  | "failed"
  | "replied";

export type CampaignStatus =
  | "draft"
  | "running"
  | "paused"
  | "completed"
  | "failed";

// ─────────────────────────────────────────────────────────────────────────────
// AnimatedCampaignIndicator
// ─────────────────────────────────────────────────────────────────────────────

interface AnimatedCampaignIndicatorProps {
  status: CampaignStatus;
  className?: string;
}

export function AnimatedCampaignIndicator({
  status,
  className,
}: AnimatedCampaignIndicatorProps) {
  const config = {
    running: {
      dotColor: "bg-emerald-500",
      ringColor: "bg-emerald-500/30",
      label: "Sequence Running",
      labelColor: "text-emerald-700 dark:text-emerald-400",
    },
    paused: {
      dotColor: "bg-amber-500",
      ringColor: "bg-amber-500/25",
      label: "Sequence Paused",
      labelColor: "text-amber-700 dark:text-amber-400",
    },
    completed: {
      dotColor: "bg-emerald-500",
      ringColor: null,
      label: "Sequence Complete",
      labelColor: "text-emerald-700 dark:text-emerald-400",
    },
    failed: {
      dotColor: "bg-red-500",
      ringColor: "bg-red-500/25",
      label: "Sequence Failed",
      labelColor: "text-red-600 dark:text-red-400",
    },
    draft: {
      dotColor: "bg-gray-400",
      ringColor: null,
      label: "Draft",
      labelColor: "text-gray-500 dark:text-gray-400",
    },
  }[status];

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      {/* Animated dot cluster */}
      <div className="relative flex items-center justify-center w-3 h-3">
        {/* Outer radial pulse ring — running or failed */}
        {(status === "running" || status === "failed") && config.ringColor && (
          <span
            className={cn(
              "absolute w-4 h-4 rounded-full animate-radial-ring",
              config.ringColor
            )}
          />
        )}
        {/* Ambient pulse — paused */}
        {status === "paused" && config.ringColor && (
          <span
            className={cn(
              "absolute w-3 h-3 rounded-full animate-ambient",
              config.ringColor
            )}
          />
        )}
        {/* Core dot */}
        <span
          className={cn(
            "relative w-2 h-2 rounded-full flex-shrink-0 z-10",
            config.dotColor
          )}
        />
      </div>

      {/* Label */}
      <AnimatePresence mode="wait">
        <motion.span
          key={status}
          initial={{ opacity: 0, x: -4 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 4 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className={cn(
            "text-[11px] font-semibold uppercase tracking-wider",
            config.labelColor
          )}
        >
          {config.label}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SmartProgressBar
// ─────────────────────────────────────────────────────────────────────────────

interface SmartProgressBarProps {
  percent: number;
  status: CampaignStatus;
}

export function SmartProgressBar({ percent, status }: SmartProgressBarProps) {
  const safePercent = Math.max(0, Math.min(100, percent));

  const barColor =
    status === "failed"
      ? "from-red-400 to-red-500"
      : status === "paused"
      ? "from-amber-400 to-amber-500"
      : status === "completed"
      ? "from-emerald-400 to-emerald-500"
      : "from-emerald-400 via-emerald-500 to-teal-400";

  const isLive = status === "running";

  return (
    <div className="flex items-center gap-3 min-w-0">
      {/* Track */}
      <div className="flex-1 h-1.5 bg-gray-100 dark:bg-white/10 rounded-full overflow-hidden relative min-w-[80px]">
        {/* Fill */}
        <motion.div
          className={cn("h-full rounded-full bg-gradient-to-r", barColor, "relative overflow-hidden")}
          initial={{ width: 0 }}
          animate={{ width: `${safePercent}%` }}
          transition={{ duration: 0.7, ease: [0.25, 0.46, 0.45, 0.94] }}
        >
          {/* Shimmer glow overlay when running */}
          {isLive && (
            <div
              className="absolute inset-0 animate-live-glow"
              style={{
                background:
                  "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.45) 50%, transparent 100%)",
                backgroundSize: "200% 100%",
              }}
            />
          )}
        </motion.div>
      </div>

      {/* Percentage */}
      <AnimatePresence mode="wait">
        <motion.span
          key={safePercent}
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="text-[11px] font-semibold text-[var(--foreground)] tabular-nums w-9 text-right flex-shrink-0"
        >
          {safePercent}%
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// RealtimeMetricsStrip
// ─────────────────────────────────────────────────────────────────────────────

interface MetricPillProps {
  label: string;
  value: number;
  color?: string;
}

function MetricPill({ label, value, color = "text-[var(--foreground)]" }: MetricPillProps) {
  return (
    <div className="flex items-center gap-1.5">
      <AnimatePresence mode="wait">
        <motion.span
          key={value}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className={cn("text-[13px] font-bold tabular-nums leading-none", color)}
        >
          {new Intl.NumberFormat().format(value)}
        </motion.span>
      </AnimatePresence>
      <span className="text-[11px] text-[var(--muted-foreground)] leading-none">{label}</span>
    </div>
  );
}

interface RealtimeMetricsStripProps {
  sent: number;
  sending: number;
  queued: number;
  failed: number;
  total: number;
}

export function RealtimeMetricsStrip({
  sent,
  sending,
  queued,
  failed,
  total,
}: RealtimeMetricsStripProps) {
  const remaining = Math.max(0, total - sent - failed);

  return (
    <div className="flex items-center gap-4 flex-wrap">
      <MetricPill label="sent" value={sent} color="text-emerald-600 dark:text-emerald-400" />
      <span className="w-px h-3 bg-gray-200 dark:bg-white/10 flex-shrink-0" />
      {sending > 0 && (
        <>
          <MetricPill label="sending" value={sending} color="text-blue-600 dark:text-blue-400" />
          <span className="w-px h-3 bg-gray-200 dark:bg-white/10 flex-shrink-0" />
        </>
      )}
      <MetricPill label="queued" value={queued} color="text-amber-600 dark:text-amber-400" />
      <span className="w-px h-3 bg-gray-200 dark:bg-white/10 flex-shrink-0" />
      {failed > 0 && (
        <>
          <MetricPill label="failed" value={failed} color="text-red-500 dark:text-red-400" />
          <span className="w-px h-3 bg-gray-200 dark:bg-white/10 flex-shrink-0" />
        </>
      )}
      <MetricPill label="remaining" value={remaining} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LiveCampaignHeader  (replaces CampaignProgressStrip)
// ─────────────────────────────────────────────────────────────────────────────

interface LiveCampaignHeaderProps {
  status: CampaignStatus;
  total: number;
  sent: number;
  sending?: number;
  queued: number;
  failed: number;
  /** Provides context for estimated completion time */
  startedAt?: string | null;
}

export function LiveCampaignHeader({
  status,
  total,
  sent,
  sending = 0,
  queued,
  failed,
  startedAt,
}: LiveCampaignHeaderProps) {
  const safeTotal = Math.max(1, total);
  const completedPercent = Math.min(100, Math.round((sent / safeTotal) * 100));

  // Estimate completion — rough heuristic: 1 send / 30s average
  const [estText, setEstText] = useState<string | null>(null);
  useEffect(() => {
    if (status !== "running" || !startedAt || sent === 0) {
      setEstText(null);
      return;
    }
    const elapsedMs = Date.now() - new Date(startedAt).getTime();
    if (elapsedMs < 5000 || sent === 0) {
      setEstText("Calculating…");
      return;
    }
    const ratePerMs = sent / elapsedMs;
    const remaining = total - sent - failed;
    if (remaining <= 0) {
      setEstText(null);
      return;
    }
    const estMs = remaining / ratePerMs;
    const estSec = Math.round(estMs / 1000);
    if (estSec < 60) setEstText(`~${estSec}s`);
    else if (estSec < 3600) setEstText(`~${Math.round(estSec / 60)}m`);
    else setEstText(`~${Math.round(estSec / 3600)}h`);
  }, [status, sent, total, failed, startedAt]);

  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className="w-full px-6 py-3.5 bg-[var(--card)] border-b border-[var(--border)] flex items-center gap-6 flex-wrap shrink-0"
      style={{ boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}
    >
      {/* State indicator */}
      <AnimatedCampaignIndicator status={status} />

      {/* Divider */}
      <div className="h-5 w-px bg-gray-200 dark:bg-white/10 shrink-0" />

      {/* Metrics */}
      <RealtimeMetricsStrip
        sent={sent}
        sending={sending}
        queued={queued}
        failed={failed}
        total={total}
      />

      {/* Spacer */}
      <div className="flex-1 min-w-[60px]" />

      {/* Progress bar + ETA */}
      <div className="flex items-center gap-4 shrink-0">
        {estText && (
          <AnimatePresence>
            <motion.span
              key={estText}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-[11px] text-[var(--muted-foreground)] whitespace-nowrap"
            >
              Est. completion: <span className="font-semibold text-[var(--foreground)]">{estText}</span>
            </motion.span>
          </AnimatePresence>
        )}
        <div className="w-40">
          <SmartProgressBar percent={completedPercent} status={status} />
        </div>
      </div>
    </motion.div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// OptimisticCampaignControls
// ─────────────────────────────────────────────────────────────────────────────

type ControlAction = "start" | "pause" | "resume" | "reset";

interface OptimisticCampaignControlsProps {
  campaignStatus: CampaignStatus;
  leadsCount: number;
  onAction: (action: ControlAction) => Promise<void>;
}

interface ControlState {
  loading: boolean;
  pendingAction: ControlAction | null;
  /** When non-null, the button is in inline-confirm mode */
  confirmAction: ControlAction | null;
  /** Transient success label */
  successLabel: string | null;
}

export function OptimisticCampaignControls({
  campaignStatus,
  leadsCount,
  onAction,
}: OptimisticCampaignControlsProps) {
  const [ctrl, setCtrl] = useState<ControlState>({
    loading: false,
    pendingAction: null,
    confirmAction: null,
    successLabel: null,
  });

  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fireAction = async (action: ControlAction) => {
    if (successTimer.current) clearTimeout(successTimer.current);
    setCtrl({ loading: true, pendingAction: action, confirmAction: null, successLabel: null });
    try {
      await onAction(action);
      const labels: Record<ControlAction, string> = {
        start: "Sequence started",
        pause: "Sequence paused",
        resume: "Sequence resumed",
        reset: "Sequence reset",
      };
      setCtrl({ loading: false, pendingAction: null, confirmAction: null, successLabel: labels[action] });
      successTimer.current = setTimeout(() => {
        setCtrl(prev => ({ ...prev, successLabel: null }));
      }, 2000);
    } catch {
      setCtrl({ loading: false, pendingAction: null, confirmAction: null, successLabel: null });
    }
  };

  const requestConfirm = (action: ControlAction) => {
    setCtrl(prev => ({ ...prev, confirmAction: action }));
  };

  const cancelConfirm = () => {
    setCtrl(prev => ({ ...prev, confirmAction: null }));
  };

  const loadingLabel = ctrl.pendingAction === "start"
    ? "Starting…"
    : ctrl.pendingAction === "pause"
    ? "Pausing…"
    : ctrl.pendingAction === "resume"
    ? "Resuming…"
    : ctrl.pendingAction === "reset"
    ? "Resetting…"
    : null;

  // ── Success flash ──
  if (ctrl.successLabel) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex items-center gap-2 w-full bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-400 rounded-lg px-3 py-2 text-xs font-medium"
      >
        <CheckCircle2 size={13} />
        {ctrl.successLabel}
      </motion.div>
    );
  }

  // ── Inline confirm state ──
  if (ctrl.confirmAction) {
    const confirmLabels: Record<ControlAction, { title: string; confirm: string }> = {
      reset: {
        title: "Reset this sequence?",
        confirm: "Yes, Reset",
      },
      resume: {
        title: "Resume deployment?",
        confirm: "Yes, Resume",
      },
      start: { title: "", confirm: "" },
      pause: { title: "", confirm: "" },
    };
    const labels = confirmLabels[ctrl.confirmAction];

    return (
      <motion.div
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/20 p-3 space-y-2.5"
      >
        <p className="text-[12px] text-amber-800 dark:text-amber-300 font-medium leading-snug">
          {labels.title}
        </p>
        <div className="flex gap-2">
          <button
            onClick={cancelConfirm}
            className="flex-1 h-8 rounded-md text-xs font-medium border border-gray-200 dark:border-white/10 text-[var(--muted-foreground)] hover:bg-gray-100 dark:hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => fireAction(ctrl.confirmAction!)}
            className="flex-1 h-8 rounded-md text-xs font-medium bg-[var(--foreground)] text-[var(--background)] hover:opacity-90 transition-opacity"
          >
            {labels.confirm}
          </button>
        </div>
      </motion.div>
    );
  }

  // ── Primary action buttons ──
  return (
    <div className="flex flex-col gap-2 w-full">
      <AnimatePresence mode="wait">
        {ctrl.loading ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex items-center justify-center gap-2 h-8 rounded-lg bg-[var(--muted)] text-[var(--muted-foreground)] text-xs font-medium"
          >
            <Loader2 size={12} className="animate-spin" />
            {loadingLabel}
          </motion.div>
        ) : (
          <motion.div
            key="controls"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-col gap-2"
          >
            {/* Running state */}
            {campaignStatus === "running" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fireAction("pause")}
                  disabled={ctrl.loading}
                  className="w-full border-amber-200 bg-amber-50/50 text-amber-700 hover:bg-amber-50 hover:border-amber-300 dark:bg-amber-950/20 dark:border-amber-900 dark:text-amber-400 transition-all shadow-sm text-xs h-8 font-medium"
                >
                  <Pause size={12} className="mr-2" />
                  Pause Sequence
                </Button>
                <button
                  onClick={() => requestConfirm("reset")}
                  className="w-full flex items-center justify-center gap-2 h-8 rounded-md text-[11.5px] font-medium text-red-600/70 hover:text-red-700 hover:bg-red-50/80 dark:text-red-400/70 dark:hover:text-red-400 dark:hover:bg-red-950/30 transition-all"
                >
                  Reset Sequence
                </button>
              </>
            )}

            {/* Paused state */}
            {campaignStatus === "paused" && (
              <>
                <Button
                  size="sm"
                  onClick={() => requestConfirm("resume")}
                  disabled={ctrl.loading}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-all text-xs h-8 font-medium"
                >
                  <Play size={12} className="mr-2" />
                  Resume Sequence
                </Button>
                <button
                  onClick={() => requestConfirm("reset")}
                  className="w-full flex items-center justify-center gap-2 h-8 rounded-md text-[11.5px] font-medium text-red-600/70 hover:text-red-700 hover:bg-red-50/80 dark:text-red-400/70 dark:hover:text-red-400 dark:hover:bg-red-950/30 transition-all"
                >
                  Reset Sequence
                </button>
              </>
            )}

            {/* Completed / failed state */}
            {(campaignStatus === "completed" || campaignStatus === "failed") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => requestConfirm("reset")}
                disabled={ctrl.loading}
                className="w-full border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-gray-900 shadow-sm transition-all text-xs h-8 font-medium"
              >
                <RefreshCw size={12} className="mr-2" />
                Start Again (Reset)
              </Button>
            )}

            {/* Draft state */}
            {campaignStatus === "draft" && (
              <Button
                size="sm"
                onClick={() => fireAction("start")}
                disabled={ctrl.loading || leadsCount === 0}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-all text-xs h-8 font-medium"
              >
                <Play size={12} className="mr-2" />
                Deploy Sequence
              </Button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// DeploymentStatusChip  (enhanced, backward-compatible)
// ─────────────────────────────────────────────────────────────────────────────

interface DeploymentStatusChipProps {
  status: LeadStatus;
  stepNumber?: number;
}

export function DeploymentStatusChip({
  status,
  stepNumber = 0,
}: DeploymentStatusChipProps) {
  const getStatusConfig = () => {
    switch (status) {
      case "queued":
        return {
          icon: <div className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />,
          bgColor: "bg-amber-50/50 dark:bg-amber-500/5",
          textColor: "text-amber-700 dark:text-amber-400",
          ringColor: "ring-amber-500/20 dark:ring-amber-500/30",
          label: "Queued",
        };
      case "sending":
        return {
          icon: (
            // Three-dot wave instead of spinner
            <span className="flex items-center gap-[2px]">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="w-1 h-1 rounded-full bg-blue-500 animate-wave-dot"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </span>
          ),
          bgColor: "bg-blue-50/50 dark:bg-blue-500/5",
          textColor: "text-blue-700 dark:text-blue-400",
          ringColor: "ring-blue-500/20 dark:ring-blue-500/30",
          label: "Sending",
        };
      case "sent":
        return {
          icon: <CheckCircle2 size={12} className="text-emerald-500" />,
          bgColor: "bg-emerald-50/50 dark:bg-emerald-500/5",
          textColor: "text-emerald-700 dark:text-emerald-400",
          ringColor: "ring-emerald-500/20 dark:ring-emerald-500/30",
          label: stepNumber > 0 ? `Step ${stepNumber} Sent` : "Delivered",
        };
      case "failed":
        return {
          icon: <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />,
          bgColor: "bg-red-50/50 dark:bg-red-500/5",
          textColor: "text-red-700 dark:text-red-400",
          ringColor: "ring-red-500/20 dark:ring-red-500/30",
          label: "Failed",
        };
      case "replied":
        return {
          icon: <Reply size={12} className="text-purple-500" />,
          bgColor: "bg-purple-50/50 dark:bg-purple-500/5",
          textColor: "text-purple-700 dark:text-purple-400",
          ringColor: "ring-purple-500/20 dark:ring-purple-500/30",
          label: "Replied",
        };
      case "pending":
      default:
        return {
          icon: <div className="w-1.5 h-1.5 rounded-full bg-gray-400 dark:bg-gray-500" />,
          bgColor: "bg-gray-50/50 dark:bg-gray-500/5",
          textColor: "text-gray-600 dark:text-gray-400",
          ringColor: "ring-gray-500/20 dark:ring-gray-500/30",
          label: "Draft",
        };
    }
  };

  const config = getStatusConfig();

  return (
    <div className="flex items-center gap-2">
      <AnimatePresence mode="wait">
        <motion.div
          key={status}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className={cn(
            "inline-flex items-center gap-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded-md ring-1 ring-inset transition-colors duration-300",
            config.bgColor,
            config.textColor,
            config.ringColor
          )}
        >
          {config.icon}
          {config.label}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LiveActivityText / InlineActivityText  (enhanced, backward-compatible)
// ─────────────────────────────────────────────────────────────────────────────

interface InlineActivityTextProps {
  status: LeadStatus;
  errorMessage?: string | null;
}

export function InlineActivityText({
  status,
  errorMessage,
}: InlineActivityTextProps) {
  const getActivityText = () => {
    switch (status) {
      case "queued":   return "Waiting in queue…";
      case "sending":  return "Personalizing and sending…";
      case "sent":     return "Delivered successfully";
      case "failed":   return errorMessage || "Failed to deliver";
      case "replied":  return "Lead responded ↩";
      case "pending":
      default:         return "Awaiting deployment";
    }
  };

  return (
    <div className="relative h-5 overflow-hidden w-full max-w-[240px]">
      <AnimatePresence mode="popLayout">
        <motion.span
          key={status}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.2, ease: "easeInOut" }}
          className={cn(
            "absolute inset-0 truncate text-[11px] flex items-center gap-1.5",
            status === "failed"
              ? "text-red-600 dark:text-red-400 font-medium"
              : status === "sending"
              ? "text-blue-600 dark:text-blue-400"
              : "text-gray-500 dark:text-gray-400"
          )}
        >
          {status === "sending" && (
            <span className="flex gap-[2px] shrink-0">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="w-1 h-1 rounded-full bg-blue-500 animate-wave-dot"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </span>
          )}
          {getActivityText()}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CampaignProgressStrip  (kept for any remaining usages — wraps LiveCampaignHeader)
// ─────────────────────────────────────────────────────────────────────────────

interface CampaignProgressStripProps {
  status: "running" | "paused" | "completed" | "draft" | "failed";
  total: number;
  sent: number;
  queued: number;
  failed: number;
}

/** @deprecated Use LiveCampaignHeader instead */
export function CampaignProgressStrip({
  status,
  total,
  sent,
  queued,
  failed,
}: CampaignProgressStripProps) {
  return (
    <LiveCampaignHeader
      status={status as CampaignStatus}
      total={total}
      sent={sent}
      queued={queued}
      failed={failed}
    />
  );
}
