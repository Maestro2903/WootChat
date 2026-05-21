"use client"

import { type ElementType, type ReactNode, useEffect, useState } from "react"
import { getHealth } from "@/lib/api"
import {
  Loader2,
  CheckCircle2,
  XCircle,
  Server,
  Shield,
  Smartphone,
  Clock,
  Zap,
  AlertTriangle,
} from "lucide-react"

function StatusChip({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${
        ok ? "bg-[#dcfce7] text-[#16a34a]" : "bg-red-500/10 text-red-500"
      }`}
    >
      {ok ? <CheckCircle2 size={12} aria-hidden="true" /> : <XCircle size={12} aria-hidden="true" />}
      {label}
    </div>
  )
}

function SettingsRow({
  icon: Icon,
  iconBg,
  iconColor,
  title,
  description,
  status,
}: {
  icon: ElementType
  iconBg: string
  iconColor: string
  title: string
  description: string
  status?: ReactNode
}) {
  return (
    <div className="flex items-center justify-between py-4 px-5">
      <div className="flex items-center gap-4">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: iconBg }}
          aria-hidden="true"
        >
          <Icon size={18} style={{ color: iconColor }} />
        </div>
        <div>
          <p className="text-sm font-medium text-[var(--foreground)]">{title}</p>
          <p className="text-xs text-[var(--muted-foreground)] mt-0.5">{description}</p>
        </div>
      </div>
      {status && <div className="flex-shrink-0">{status}</div>}
    </div>
  )
}

function PolicyCard({
  icon: Icon,
  iconBg,
  iconColor,
  title,
  description,
}: {
  icon: ElementType
  iconBg: string
  iconColor: string
  title: string
  description: string
}) {
  return (
    <div className="flex items-start gap-3 p-4 bg-[var(--card)] border border-[var(--border)] rounded-xl">
      <div
        className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
        style={{ background: iconBg }}
        aria-hidden="true"
      >
        <Icon size={16} style={{ color: iconColor }} />
      </div>
      <div>
        <p className="text-sm font-semibold text-[var(--foreground)]">{title}</p>
        <p className="text-xs text-[var(--muted-foreground)] mt-1 leading-relaxed">{description}</p>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const [health, setHealth] = useState<{
    status: string
    evolution: { connected: boolean; state?: string }
  } | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const res = await getHealth()
        setHealth(res.data)
      } catch {
        setHealth({ status: "error", evolution: { connected: false, state: "UNREACHABLE" } })
      } finally {
        setLoading(false)
      }
    }
    fetchHealth()
    const interval = setInterval(fetchHealth, 15000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[var(--foreground)]">Settings</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-0.5">Application configuration and connection status</p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-8">
      {/* System Connections */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border)]">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">System Connections</h2>
          <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Status of internal services and external APIs</p>
        </div>

        <div className="divide-y divide-[var(--border)]">
          <SettingsRow
            icon={Server}
            iconBg="#f1f0ee"
            iconColor="#191919"
            title="Backend API Service"
            description="Core application server, database, and BullMQ job manager"
            status={
              loading ? (
                <Loader2 size={16} className="animate-spin text-[var(--muted-foreground)]" aria-label="Checking status" />
              ) : (
                <StatusChip ok={health?.status === "healthy"} label={health?.status === "healthy" ? "Online" : "Offline"} />
              )
            }
          />

          <SettingsRow
            icon={Smartphone}
            iconBg="#dcfce7"
            iconColor="#16a34a"
            title="Evolution API (WhatsApp)"
            description={`Message transmission gateway${health?.evolution?.state ? ` · State: ${health.evolution.state}` : ""}`}
            status={
              loading ? (
                <Loader2 size={16} className="animate-spin text-[var(--muted-foreground)]" aria-label="Checking status" />
              ) : (
                <StatusChip
                  ok={health?.evolution?.connected ?? false}
                  label={health?.evolution?.connected ? "Connected" : "Disconnected"}
                />
              )
            }
          />
        </div>
      </div>

      {/* Anti-Ban Policies */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Shield size={16} className="text-[var(--primary)]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Global Anti-Ban Policies</h2>
        </div>
        <p className="text-sm text-[var(--muted-foreground)] mb-4 leading-relaxed">
          These protections are hard-coded into the worker and cannot be disabled. They protect against WhatsApp account bans caused by aggressive sending patterns.
        </p>

        <div className="grid grid-cols-1 gap-3">
          <PolicyCard
            icon={Clock}
            iconBg="#fef3c7"
            iconColor="#d97706"
            title="Working Hours Enforcement"
            description="All sending is restricted to 7:00 AM – 11:00 PM server time. Jobs scheduled outside this window are automatically delayed until the next available slot."
          />
          <PolicyCard
            icon={Zap}
            iconBg="#dbeafe"
            iconColor="#2563eb"
            title="Macro Cooldowns"
            description="After every 15–20 consecutive messages, the queue automatically pauses for 10–20 minutes. This simulates natural human sending patterns and prevents rate-limit triggers."
          />
          <PolicyCard
            icon={Shield}
            iconBg="#dcfce7"
            iconColor="#16a34a"
            title="Randomized Micro-Delays"
            description="Each message send includes a randomized delay (configured per campaign) to simulate natural typing speed and network latency variation."
          />
          <PolicyCard
            icon={AlertTriangle}
            iconBg="#fff3f0"
            iconColor="#f05a3b"
            title="Message Variants"
            description="Templates support A/B variants (separated by ---). The worker randomly selects a variant per lead, reducing repeated-message detection by WhatsApp spam filters."
          />
        </div>
      </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Connection Summary</h2>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted-foreground)]">Backend</span>
                <StatusChip ok={health?.status === "ok"} label={health?.status === "ok" ? "Online" : "Offline"} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted-foreground)]">WhatsApp</span>
                <StatusChip ok={health?.evolution?.connected ?? false} label={health?.evolution?.connected ? "Ready" : "Offline"} />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--primary-subtle)] p-5">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Operator Notes</h2>
            <p className="mt-2 text-xs leading-5 text-[var(--muted-foreground)]">
              Settings are intentionally informational for this internal MVP. Campaign-level send limits live inside each campaign’s Safety tab.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Runtime</h2>
            <div className="mt-3 space-y-2 text-xs text-[var(--muted-foreground)]">
              <div className="flex justify-between"><span>Backend</span><span className="font-mono">:3001</span></div>
              <div className="flex justify-between"><span>Worker</span><span>BullMQ</span></div>
              <div className="flex justify-between"><span>Refresh</span><span>15s</span></div>
            </div>
          </div>
        </aside>
      </div>

      {/* App Info */}
      <div className="text-xs text-[var(--muted-foreground)] pt-4 border-t border-[var(--border)] flex items-center justify-between">
        <span>Outreach · WhatsApp CRM · Internal tool</span>
        <span>Backend: :3001 · Worker: BullMQ</span>
      </div>
    </div>
  )
}
