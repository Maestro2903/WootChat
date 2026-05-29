"use client"

import { useEffect, useState, useMemo } from "react"
import { getHealth } from "@/lib/api"
import {
  Loader2,
  CheckCircle2,
  XCircle,
  Server,
  Smartphone,
  Clock,
  Zap,
  User,
  Settings2,
  Activity,
  Save,
  ShieldAlert,
  Send,
  Database,
  BarChart2,
  Wifi,
  MessageCircle,
  Globe,
  Bell,
  SlidersHorizontal,
  RefreshCw
} from "lucide-react"
import { getBrowserClient, getClerkSupabaseClient } from "@/utils/supabase/browser-singleton"
import { useUser } from "@clerk/nextjs"
import { toast } from "sonner"
import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

function StatusPulse({ ok, warning = false }: { ok?: boolean; warning?: boolean }) {
  if (warning) {
    return (
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
      </span>
    )
  }
  if (ok) {
    return (
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
      </span>
    )
  }
  return (
    <span className="relative flex h-2 w-2">
      <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
    </span>
  )
}

// UI Components
const Section = ({ title, description, children }: { title: string, description?: string, children: React.ReactNode }) => (
  <div className="flex flex-col gap-5 py-6 first:pt-0 border-b border-[var(--border)]/50 last:border-0">
    <div>
      <h3 className="text-sm font-medium text-[var(--foreground)]">{title}</h3>
      {description && <p className="text-[13px] text-[var(--muted-foreground)] mt-1">{description}</p>}
    </div>
    <div className="w-full max-w-2xl">
      {children}
    </div>
  </div>
);

const Label = ({ children, htmlFor }: { children: React.ReactNode, htmlFor?: string }) => (
  <label htmlFor={htmlFor} className="block text-[13px] font-medium text-[var(--foreground)] mb-1.5">
    {children}
  </label>
);

const Input = ({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input 
    className={cn(
      "w-full h-9 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1 text-[13px] shadow-sm transition-colors",
      "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary",
      "placeholder:text-[var(--muted-foreground)]",
      className
    )}
    {...props}
  />
);

const Select = ({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) => (
  <select 
    className={cn(
      "w-full h-9 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1 text-[13px] shadow-sm transition-colors appearance-none",
      "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary focus-visible:border-primary",
      className
    )}
    {...props}
  >
    {children}
  </select>
);

const Switch = ({ checked, onChange, label, description }: { checked: boolean, onChange: (checked: boolean) => void, label: string, description?: string }) => (
  <label className="flex items-start gap-3 cursor-pointer group">
    <div className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all mt-0.5">
      <input 
        type="checkbox" 
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <div className="h-full w-full rounded-full bg-[var(--border)] peer-checked:bg-[var(--foreground)] transition-colors dark:bg-[var(--secondary)] dark:peer-checked:bg-white"></div>
      <div className="absolute left-0.5 h-4 w-4 rounded-full bg-white dark:bg-black transition-transform peer-checked:translate-x-4 shadow-sm"></div>
    </div>
    <div className="grid gap-1">
      <span className="text-[13px] font-medium text-[var(--foreground)]">{label}</span>
      {description && <p className="text-[13px] text-[var(--muted-foreground)] leading-snug">{description}</p>}
    </div>
  </label>
);


type TabId = 'general' | 'whatsapp' | 'deliverability' | 'engine' | 'diagnostics' | 'advanced';

const TABS: { id: TabId; label: string; icon: any }[] = [
  { id: 'general', label: 'General', icon: User },
  { id: 'deliverability', label: 'Deliverability', icon: Send },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'engine', label: 'Campaign Engine', icon: Zap },
  { id: 'diagnostics', label: 'Diagnostics', icon: Activity },
  { id: 'advanced', label: 'Advanced', icon: SlidersHorizontal },
];

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState<TabId>('general')
  const [health, setHealth] = useState<any>(null)
  const [queueStats, setQueueStats] = useState<any>(null)
  const { user: clerkUser, isLoaded: clerkLoaded } = useUser()
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [instanceInfo, setInstanceInfo] = useState<any>(null)
  
  const [initialSettings, setInitialSettings] = useState<any>(null)
  const [settings, setSettings] = useState({
    max_daily_sends: 500,
    max_hourly_sends: 50,
    queue_speed: 1,
    min_send_delay: 30,
    max_send_delay: 60,
    macro_cooldown_enabled: true,
    macro_cooldown_messages: 20,
    macro_cooldown_delay_min: 10,
    working_hours_enabled: false,
    working_hours_start: "09:00",
    working_hours_end: "17:00",
    working_days: ["1", "2", "3", "4", "5"],
    timezone: "UTC",
    retry_count: 3,
    retry_delay: 60,
    spam_protection_level: "standard",
  });

  const isDirty = useMemo(() => {
    if (!initialSettings) return false;
    return JSON.stringify(settings) !== JSON.stringify(initialSettings);
  }, [settings, initialSettings]);

  useEffect(() => {
    if (!clerkLoaded) return;

    if (clerkUser) {
      setUser({ 
        id: clerkUser.id, 
        email: clerkUser.primaryEmailAddress?.emailAddress || clerkUser.emailAddresses?.[0]?.emailAddress || "", 
        role: "user",
        avatar_url: clerkUser.imageUrl,
        name: clerkUser.fullName || clerkUser.firstName || ""
      })
      
      const loadUserDataAndSettings = async () => {
        try {
          const supabase = await getClerkSupabaseClient()
          
          // Fetch Instance
          const { data: inst } = await supabase.from('whatsapp_instances')
            .select('*')
            .eq('user_id', clerkUser.id)
            .maybeSingle()
          if (inst) setInstanceInfo(inst);
            
          // Fetch Settings
          const res = await fetch('/api/settings')
          const resData = await res.json()
          if (resData.success) {
            setSettings(resData.data);
            setInitialSettings(resData.data);
          }
        } catch (err) {
          console.error("[Settings] Error loading user settings:", err);
        }
      }
      loadUserDataAndSettings()
    } else {
      setUser(null)
    }

    const fetchLiveTelemetry = async () => {
      try {
        const [healthRes, queueRes] = await Promise.all([
          getHealth().catch(() => null),
          fetch('/api/queue/stats').then(r => r.json()).catch(() => null)
        ])
        
        if (healthRes?.data) setHealth(healthRes.data)
        else setHealth({ status: "error", evolution: { connected: false, state: "UNREACHABLE" } })

        if (queueRes?.success) setQueueStats(queueRes.data)
      } catch (e) {
        // fail silently for telemetry loops
      } finally {
        setLoading(false)
      }
    }

    fetchLiveTelemetry()
    const interval = setInterval(fetchLiveTelemetry, 10000) // Poll every 10s
    return () => clearInterval(interval)
  }, [clerkUser, clerkLoaded])
  
  const handleSettingsSave = async () => {
    setSavingSettings(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Settings saved successfully.");
        setInitialSettings(settings);
      } else {
        toast.error("Failed to save settings: " + data.error);
      }
    } catch (err) {
      toast.error("An error occurred while saving.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDiscard = () => {
    if (initialSettings) {
      setSettings(initialSettings);
    }
  }

  const updateSetting = (key: string, value: any) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  return (
    <div className="w-full max-w-[1100px] mx-auto pb-32 animate-in fade-in duration-500">
      
      {/* HEADER */}
      <div className="mb-8 pl-4 lg:pl-0 pt-4">
        <h1 className="text-2xl font-semibold text-[var(--foreground)] tracking-tight">Settings</h1>
        <p className="text-[14px] text-[var(--muted-foreground)] mt-1.5">
          Manage your workspace preferences, delivery engine, and connected accounts.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-10 items-start">
        
        {/* SIDEBAR NAVIGATION */}
        <div className="w-full lg:w-56 shrink-0 lg:sticky lg:top-8 flex flex-row lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible pb-4 lg:pb-0 hide-scrollbar px-4 lg:px-0">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all text-left whitespace-nowrap lg:whitespace-normal",
                  isActive 
                    ? "bg-[var(--secondary)] text-[var(--foreground)]" 
                    : "text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50"
                )}
              >
                <Icon size={16} className={cn(isActive ? "text-[var(--foreground)]" : "opacity-70")} />
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* CONTENT AREA */}
        <div className="flex-1 min-w-0 bg-[var(--background)] lg:bg-transparent px-4 lg:px-0 w-full">
          
          {/* GENERAL TAB */}
          {activeTab === 'general' && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <Section 
                title="Profile Information" 
                description="Your personal account details."
              >
                <div className="flex items-center gap-6 mb-6">
                  <div className="w-16 h-16 rounded-full bg-[var(--secondary)] border border-[var(--border)] overflow-hidden flex items-center justify-center shadow-sm">
                    {user?.avatar_url ? (
                      <img src={user.avatar_url} alt="Profile" className="w-full h-full object-cover" />
                    ) : (
                      <User size={24} className="text-[var(--muted-foreground)]" />
                    )}
                  </div>
                  <div>
                    <button className="text-[13px] font-medium px-3 py-1.5 bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 rounded-md border border-[var(--border)] transition-colors">
                      Upload new picture
                    </button>
                  </div>
                </div>

                <div className="grid gap-4">
                  <div>
                    <Label>Full Name</Label>
                    <Input readOnly value={user?.name || ''} placeholder="Jane Doe" className="bg-[var(--secondary)]/50 text-[var(--muted-foreground)]" />
                  </div>
                  <div>
                    <Label>Email Address</Label>
                    <Input readOnly value={user?.email || ''} className="bg-[var(--secondary)]/50 text-[var(--muted-foreground)]" />
                  </div>
                </div>
              </Section>

              <Section 
                title="Workspace" 
                description="Details about your current organization."
              >
                <div>
                  <Label>Workspace ID</Label>
                  <div className="flex items-center gap-2">
                    <Input readOnly value={user?.id || ''} className="font-mono text-[12px] bg-[var(--secondary)]/50 text-[var(--muted-foreground)]" />
                  </div>
                </div>
              </Section>
            </div>
          )}

          {/* WHATSAPP TAB */}
          {activeTab === 'whatsapp' && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <Section 
                title="Connected Account" 
                description="Manage your primary WhatsApp connection for sending messages."
              >
                <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-5">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-[#25D366]/10 rounded-lg">
                        <MessageCircle size={18} className="text-[#25D366]" />
                      </div>
                      <div>
                        <h4 className="text-[14px] font-medium text-[var(--foreground)]">Primary WhatsApp</h4>
                        <p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">
                          {instanceInfo?.owner_jid ? `+${instanceInfo.owner_jid.split('@')[0]}` : 'Not connected'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPulse ok={instanceInfo?.status === 'connected'} warning={instanceInfo?.status === 'connecting'} />
                      <span className="text-[12px] font-medium capitalize text-[var(--muted-foreground)]">
                        {instanceInfo?.status || 'Offline'}
                      </span>
                    </div>
                  </div>

                  {instanceInfo ? (
                    <div className="flex gap-3">
                      <button className="text-[13px] font-medium px-4 py-2 bg-[var(--secondary)] hover:bg-[var(--secondary)]/80 rounded-md border border-[var(--border)] transition-colors">
                        Re-sync Connection
                      </button>
                      <button className="text-[13px] font-medium px-4 py-2 text-red-500 hover:bg-red-500/10 rounded-md transition-colors">
                        Disconnect
                      </button>
                    </div>
                  ) : (
                    <button className="text-[13px] font-medium px-4 py-2 bg-[var(--foreground)] text-[var(--background)] hover:opacity-90 rounded-md transition-colors">
                      Connect WhatsApp
                    </button>
                  )}
                </div>
              </Section>
            </div>
          )}

          {/* DELIVERABILITY TAB */}
          {activeTab === 'deliverability' && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <Section 
                title="Sending Limits" 
                description="Control how many messages your workspace can send to protect your reputation."
              >
                <div className="grid sm:grid-cols-2 gap-6">
                  <div>
                    <Label>Daily sending limit</Label>
                    <Input 
                      type="number" 
                      value={settings.max_daily_sends} 
                      onChange={e => updateSetting('max_daily_sends', parseInt(e.target.value))}
                    />
                    <p className="text-[12px] text-[var(--muted-foreground)] mt-1.5">Maximum messages sent per 24 hours.</p>
                  </div>
                  <div>
                    <Label>Hourly burst limit</Label>
                    <Input 
                      type="number" 
                      value={settings.max_hourly_sends} 
                      onChange={e => updateSetting('max_hourly_sends', parseInt(e.target.value))}
                    />
                    <p className="text-[12px] text-[var(--muted-foreground)] mt-1.5">Prevents sending too fast in a short window.</p>
                  </div>
                </div>
              </Section>

              <Section 
                title="Working Hours" 
                description="Automatically pause and delay messages sent outside of your business hours."
              >
                <Switch 
                  checked={settings.working_hours_enabled}
                  onChange={e => updateSetting('working_hours_enabled', e)}
                  label="Enforce working hours"
                  description="Messages queued outside these hours will be sent when working hours resume."
                />

                {settings.working_hours_enabled && (
                  <div className="mt-5 grid sm:grid-cols-3 gap-4 p-4 bg-[var(--card)] border border-[var(--border)] rounded-lg">
                    <div className="sm:col-span-3">
                      <Label>Timezone</Label>
                      <Select 
                        value={settings.timezone}
                        onChange={e => updateSetting('timezone', e.target.value)}
                      >
                        <option value="UTC">UTC (Coordinated Universal Time)</option>
                        <option value="America/New_York">Eastern Time (ET)</option>
                        <option value="America/Chicago">Central Time (CT)</option>
                        <option value="America/Denver">Mountain Time (MT)</option>
                        <option value="America/Los_Angeles">Pacific Time (PT)</option>
                        <option value="Europe/London">London (GMT/BST)</option>
                        <option value="Asia/Kolkata">India (IST)</option>
                      </Select>
                    </div>
                    <div>
                      <Label>Start time</Label>
                      <Input 
                        type="time" 
                        value={settings.working_hours_start}
                        onChange={e => updateSetting('working_hours_start', e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>End time</Label>
                      <Input 
                        type="time" 
                        value={settings.working_hours_end}
                        onChange={e => updateSetting('working_hours_end', e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </Section>
            </div>
          )}

          {/* CAMPAIGN ENGINE TAB */}
          {activeTab === 'engine' && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <Section 
                title="Typing Simulation" 
                description="Add random delays between messages to mimic human behavior."
              >
                <div className="grid sm:grid-cols-2 gap-6">
                  <div>
                    <Label>Minimum delay (seconds)</Label>
                    <Input 
                      type="number" 
                      value={settings.min_send_delay} 
                      onChange={e => updateSetting('min_send_delay', parseInt(e.target.value))}
                    />
                  </div>
                  <div>
                    <Label>Maximum delay (seconds)</Label>
                    <Input 
                      type="number" 
                      value={settings.max_send_delay} 
                      onChange={e => updateSetting('max_send_delay', parseInt(e.target.value))}
                    />
                  </div>
                </div>
              </Section>

              <Section 
                title="Macro Cooldowns" 
                description="Simulate natural human breaks by pausing the entire queue after a certain volume."
              >
                <Switch 
                  checked={settings.macro_cooldown_enabled}
                  onChange={e => updateSetting('macro_cooldown_enabled', e)}
                  label="Enable macro cooldowns"
                  description="Highly recommended for warming up new accounts."
                />

                {settings.macro_cooldown_enabled && (
                  <div className="mt-5 grid sm:grid-cols-2 gap-6 p-4 bg-[var(--card)] border border-[var(--border)] rounded-lg">
                    <div>
                      <Label>Pause after (messages)</Label>
                      <Input 
                        type="number" 
                        value={settings.macro_cooldown_messages} 
                        onChange={e => updateSetting('macro_cooldown_messages', parseInt(e.target.value))}
                      />
                    </div>
                    <div>
                      <Label>Cooldown duration (minutes)</Label>
                      <Input 
                        type="number" 
                        value={settings.macro_cooldown_delay_min} 
                        onChange={e => updateSetting('macro_cooldown_delay_min', parseInt(e.target.value))}
                      />
                    </div>
                  </div>
                )}
              </Section>
            </div>
          )}

          {/* ADVANCED TAB */}
          {activeTab === 'advanced' && (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <Section 
                title="Concurrency Controls" 
                description="Manage how many background workers process your queue simultaneously."
              >
                <div className="max-w-md">
                  <div className="flex items-center justify-between mb-3">
                    <Label>Worker multiplier</Label>
                    <span className="text-[12px] font-medium bg-[var(--secondary)] px-2 py-0.5 rounded text-[var(--foreground)] border border-[var(--border)]">{settings.queue_speed}x</span>
                  </div>
                  <input 
                    type="range" 
                    min="1" max="5" 
                    value={settings.queue_speed} 
                    onChange={e => updateSetting('queue_speed', parseInt(e.target.value))}
                    className="w-full accent-[var(--foreground)] h-1.5 bg-[var(--secondary)] rounded-lg appearance-none cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-[var(--muted-foreground)] mt-2 font-medium">
                    <span>Safe</span>
                    <span>Aggressive</span>
                  </div>
                  <p className="text-[12px] text-[var(--muted-foreground)] mt-4">
                    Increasing concurrency can speed up campaigns but increases the risk of rate limiting. Keep at 1x for optimal safety.
                  </p>
                </div>
              </Section>

              <Section 
                title="Retry Logic" 
                description="Configure how the system handles transient failures."
              >
                <div className="grid sm:grid-cols-2 gap-6">
                  <div>
                    <Label>Auto-retry limit</Label>
                    <Input 
                      type="number" 
                      value={settings.retry_count} 
                      onChange={e => updateSetting('retry_count', parseInt(e.target.value))}
                    />
                    <p className="text-[12px] text-[var(--muted-foreground)] mt-1.5">Attempts before marking a message as failed.</p>
                  </div>
                </div>
              </Section>
            </div>
          )}

          {/* DIAGNOSTICS TAB */}
          {activeTab === 'diagnostics' && (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
              
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-medium text-[var(--foreground)]">System Status</h3>
                  <p className="text-[13px] text-[var(--muted-foreground)] mt-1">Live overview of your infrastructure health.</p>
                </div>
                {loading && <Loader2 size={16} className="animate-spin text-[var(--muted-foreground)]" />}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-sm flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Server size={16} className="text-[var(--muted-foreground)]" />
                    <div>
                      <p className="text-[13px] font-medium text-[var(--foreground)]">Database</p>
                      <p className="text-[12px] text-[var(--muted-foreground)]">
                        {health?.database?.latencyMs ? `${health.database.latencyMs}ms latency` : 'Checking...'}
                      </p>
                    </div>
                  </div>
                  <StatusPulse ok={health?.status === 'healthy'} warning={health?.status === 'degraded'} />
                </div>

                <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-sm flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Database size={16} className="text-[var(--muted-foreground)]" />
                    <div>
                      <p className="text-[13px] font-medium text-[var(--foreground)]">Redis Cache</p>
                      <p className="text-[12px] text-[var(--muted-foreground)]">
                        {queueStats !== null ? 'Connected' : 'Offline'}
                      </p>
                    </div>
                  </div>
                  <StatusPulse ok={queueStats !== null} />
                </div>
              </div>

              <h3 className="text-sm font-medium text-[var(--foreground)] mt-8">Queue Pipeline</h3>
              
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-sm">
                  <p className="text-[12px] font-medium text-[var(--muted-foreground)] mb-1">Waiting</p>
                  <p className="text-xl font-semibold text-[var(--foreground)]">{queueStats?.waiting ?? '-'}</p>
                </div>
                <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-sm">
                  <p className="text-[12px] font-medium text-[var(--muted-foreground)] mb-1">Active</p>
                  <p className="text-xl font-semibold text-blue-500">{queueStats?.active ?? '-'}</p>
                </div>
                <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-sm">
                  <p className="text-[12px] font-medium text-[var(--muted-foreground)] mb-1">Delayed</p>
                  <p className="text-xl font-semibold text-amber-500">{queueStats?.delayed ?? '-'}</p>
                </div>
                <div className="p-4 bg-[var(--card)] border border-[var(--border)] rounded-xl shadow-sm">
                  <p className="text-[12px] font-medium text-[var(--muted-foreground)] mb-1">Failed</p>
                  <p className="text-xl font-semibold text-red-500">{queueStats?.failed ?? '-'}</p>
                </div>
              </div>

            </div>
          )}

        </div>
      </div>

      {/* FLOATING SAVE BAR */}
      <div className={cn(
        "fixed bottom-8 left-1/2 -translate-x-1/2 z-50 transition-all duration-400 ease-out",
        isDirty ? "translate-y-0 opacity-100 scale-100" : "translate-y-8 opacity-0 scale-95 pointer-events-none"
      )}>
        <div className="bg-[var(--foreground)] text-[var(--background)] px-5 py-3.5 rounded-full shadow-2xl flex items-center gap-6 border border-white/10 dark:border-white/5">
          <div className="text-[13px] font-medium px-2">
            Unsaved changes
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={handleDiscard}
              disabled={savingSettings}
              className="text-[13px] font-medium px-3 py-1.5 text-[var(--background)]/70 hover:text-[var(--background)] transition-colors rounded-full"
            >
              Reset
            </button>
            <button 
              onClick={handleSettingsSave}
              disabled={savingSettings}
              className="flex items-center gap-2 bg-[var(--background)] text-[var(--foreground)] px-4 py-1.5 rounded-full text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 transition-all"
            >
              {savingSettings ? <Loader2 size={14} className="animate-spin" /> : null}
              Save Settings
            </button>
          </div>
        </div>
      </div>

    </div>
  )
}
