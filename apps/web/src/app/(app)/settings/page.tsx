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
  User,
} from "lucide-react"
import { getBrowserClient } from "@/utils/supabase/browser-singleton"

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
    <div className="flex items-start gap-3 p-5 bg-[var(--card)] rounded-xl shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5"
        style={{ background: iconBg }}
        aria-hidden="true"
      >
        <Icon size={18} style={{ color: iconColor }} />
      </div>
      <div>
        <p className="text-sm font-semibold text-[var(--foreground)]">{title}</p>
        <p className="text-xs text-[var(--muted-foreground)] mt-1.5 leading-relaxed">{description}</p>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const [health, setHealth] = useState<{
    status: string
    evolution: { connected: boolean; reachable?: boolean; state?: string; latencyMs?: number }
    database?: { connected: boolean; latencyMs?: number }
    instance?: { exists: boolean; status: string | null; instanceName: string | null }
  } | null>(null)
  const [user, setUser] = useState<{ id: string; email: string; role?: string; avatar_url?: string; name?: string } | null>(null)
  const [loading, setLoading] = useState(true)
  const [updatingProfile, setUpdatingProfile] = useState(false)
  const [nameInput, setNameInput] = useState("")

  useEffect(() => {
    // Use the singleton — never recreate the browser client
    const supabase = getBrowserClient()
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        setUser({ 
          id: data.user.id, 
          email: data.user.email || "", 
          role: data.user.role,
          // avatar_url is now a Storage URL, not a base64 string
          avatar_url: data.user.user_metadata?.avatar_url,
          name: data.user.user_metadata?.name
        })
        setNameInput(data.user.user_metadata?.name || "")
      }
    })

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

  const handleProfilePicUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUpdatingProfile(true);
    try {
      // CRITICAL FIX: Upload to Supabase Storage and store only the URL.
      // Previously the full base64 Data URI was stored in user_metadata, which
      // inflated the JWT by 50-200KB and caused 39 cookie chunks → HTTP 431.
      const supabase = getBrowserClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not authenticated');

      const ext = file.name.split('.').pop() ?? 'jpg';
      const filePath = `avatars/${user.id}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('media')
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

      const { data: urlData } = supabase.storage.from('media').getPublicUrl(filePath);
      const publicUrl = urlData.publicUrl;

      // Store only the short URL (~100 chars) — not the multi-KB base64 string
      await supabase.auth.updateUser({ data: { avatar_url: publicUrl } });
      setUser(prev => prev ? { ...prev, avatar_url: publicUrl } : null);
    } catch (err) {
      console.error('[Settings] Avatar upload failed:', err);
    } finally {
      setUpdatingProfile(false);
    }
  };

  const handleNameUpdate = async () => {
    setUpdatingProfile(true);
    // Use the singleton — avoid spawning a new autoRefreshToken timer
    const supabase = getBrowserClient();
    const { data } = await supabase.auth.updateUser({
      data: { name: nameInput }
    });
    if (data?.user) {
      setUser(prev => prev ? { ...prev, name: nameInput } : null);
    }
    setUpdatingProfile(false);
  };

  return (
    <div className="space-y-10 animate-fade-in w-full">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[var(--foreground)]">Settings</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-0.5">Application configuration and connection status</p>
      </div>

      <div className="space-y-10">
      {/* Account Details */}
      <div className="bg-[var(--card)] rounded-xl overflow-hidden shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
        <div className="px-6 py-5 border-b border-[#e5e3df]/40 flex items-center gap-2">
          <User size={16} className="text-[var(--primary)]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Account Details</h2>
            <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">Your authenticated session information</p>
          </div>
        </div>
        <div className="p-6 flex flex-col sm:flex-row gap-8">
          <div className="flex flex-col items-center gap-3">
            <div className="w-20 h-20 rounded-full bg-[#f05a3b] text-white flex items-center justify-center font-bold text-3xl flex-shrink-0 shadow-sm relative overflow-hidden group">
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                user?.email?.charAt(0).toUpperCase() || "?"
              )}
              <label className="absolute inset-0 bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity text-[10px] font-medium">
                {updatingProfile ? <Loader2 size={14} className="animate-spin" /> : "Upload"}
                <input type="file" accept="image/*" className="hidden" onChange={handleProfilePicUpload} disabled={updatingProfile} />
              </label>
            </div>
          </div>
          <div className="flex-1 min-w-0 space-y-4">
            <div>
              <h3 className="text-sm font-medium text-[var(--muted-foreground)]">Email Address</h3>
              <p className="text-base font-semibold text-[var(--foreground)]">{user?.email || "Loading..."}</p>
            </div>
            <div className="max-w-xs">
              <h3 className="text-sm font-medium text-[var(--muted-foreground)] mb-1">Display Name</h3>
              <div className="flex items-center gap-2">
                <input 
                  type="text" 
                  value={nameInput} 
                  onChange={(e) => setNameInput(e.target.value)} 
                  placeholder="Enter your name"
                  className="h-9 w-full rounded-md border border-[var(--border)] bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--primary)]"
                />
                <button 
                  onClick={handleNameUpdate}
                  disabled={updatingProfile || nameInput === user?.name}
                  className="h-9 px-3 inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[var(--primary)]/90 disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2 text-xs text-[var(--muted-foreground)]">
              {user?.id && (
                 <span className="bg-[#faf9f7] border border-[#e5e3df]/60 px-2 py-0.5 rounded-md font-mono text-[10px] truncate max-w-full">
                   ID: {user.id}
                 </span>
              )}
              <span className="capitalize">{user?.role || 'Authenticated'} User</span>
            </div>
          </div>
        </div>
      </div>

      {/* System Connections */}
      <div className="bg-[var(--card)] rounded-xl overflow-hidden shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
        <div className="px-6 py-5 border-b border-[#e5e3df]/40">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">System Connections</h2>
          <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Status of internal services and external APIs</p>
        </div>

        <div className="divide-y divide-[var(--border)]">
          <SettingsRow
            icon={Server}
            iconBg="#f1f0ee"
            iconColor="#191919"
            title="Backend API Service"
            description={`Core application server, database, and BullMQ job manager${health?.database?.latencyMs != null ? ` · DB ${health.database.latencyMs}ms` : ''}`}
            status={
              loading ? (
                <Loader2 size={16} className="animate-spin text-[var(--muted-foreground)]" aria-label="Checking status" />
              ) : health?.status === 'degraded' ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                  <AlertTriangle size={12} aria-hidden="true" />
                  Degraded
                </div>
              ) : (
                <StatusChip ok={health?.status === 'healthy'} label={health?.status === 'healthy' ? 'Online' : 'Offline'} />
              )
            }
          />

          <SettingsRow
            icon={Smartphone}
            iconBg="#dcfce7"
            iconColor="#16a34a"
            title="Evolution API (WhatsApp)"
            description={`Message transmission gateway${health?.evolution?.state ? ` · State: ${health.evolution.state}` : ''}${health?.evolution?.latencyMs != null ? ` · ${health.evolution.latencyMs}ms` : ''}`}
            status={
              loading ? (
                <Loader2 size={16} className="animate-spin text-[var(--muted-foreground)]" aria-label="Checking status" />
              ) : (
                <StatusChip
                  ok={health?.evolution?.connected ?? false}
                  label={health?.evolution?.connected ? 'Connected' : health?.evolution?.reachable === false ? 'Unreachable' : 'Disconnected'}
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
      
      {/* App Info */}
      <div className="text-xs text-[var(--muted-foreground)] pt-4 border-t border-[var(--border)] flex items-center justify-between">
        <span>WootChat · WhatsApp CRM · Internal tool</span>
        <span>Backend: :3001 · Worker: BullMQ</span>
      </div>
    </div>
  )
}
