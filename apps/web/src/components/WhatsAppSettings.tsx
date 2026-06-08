"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { evolution } from "@/lib/evolution-sdk";
import { useAuth } from "@clerk/nextjs";
import { useEvolutionStream } from "@/hooks/useEvolutionStream";
import { Button } from "@/components/ui/Button";
import { getInstance, upsertInstance, deleteInstance } from "@/lib/api";
import {
  Loader2, Smartphone, CheckCircle, Plus, RefreshCw,
  Key, Copy, Check, Power, PowerOff, RotateCcw, Trash2,
  Wifi, WifiOff, Signal, User, Phone, Hash, Shield,
  AlertTriangle, QrCode, ChevronDown,
} from "lucide-react";

interface InstanceRecord {
  id: string;
  instance_name: string;
  status: string;
  evolution_instance_id: string | null;
  api_token: string | null;
  phone_number: string | null;
  owner_jid: string | null;
  profile_name: string | null;
  profile_pic_url: string | null;
}

type Presence = "available" | "unavailable";
type ActionState = "idle" | "loading" | "success" | "error";

const QR_REFRESH_INTERVAL_MS = 45_000;

export function WhatsAppSettings() {
  const { userId, isLoaded } = useAuth();

  const [instance, setInstance] = useState<InstanceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [creatingStep, setCreatingStep] = useState<string>("");
  const [reconciling, setReconciling] = useState(false);
  const [localQr, setLocalQr] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [actionStates, setActionStates] = useState<Record<string, ActionState>>({});
  const [presence, setPresence] = useState<Presence>("available");
  const [showDangerZone, setShowDangerZone] = useState(false);
  const [qrCountdown, setQrCountdown] = useState(QR_REFRESH_INTERVAL_MS / 1000);

  const instanceRef = useRef<InstanceRecord | null>(null);
  useEffect(() => { instanceRef.current = instance; }, [instance]);

  const qrTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const qrCountdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopStreamRef = useRef<(() => void) | null>(null);

  const { connectionState, qrCode: streamQr, isStreaming } = useEvolutionStream({
    instanceName: instance?.instance_name ?? null,
    stopRef: stopStreamRef,
    onNotFound: useCallback(async () => {
      console.warn("[WhatsAppSettings] onNotFound: stale DB record detected at runtime. Wiping and re-syncing.");
      setReconciling(true);
      stopQrTimers();
      setLocalQr(null);
      const current = instanceRef.current;
      if (current) {
        try {
          await deleteInstance(current.instance_name);
        } catch { /* non-fatal */ }
        setInstance(null);
        instanceRef.current = null;
      }
      setReconciling(false);
    }, []),
    onConnected: useCallback(async () => {
      console.log("[WhatsAppSettings] onConnected fired");
      const current = instanceRef.current;
      if (!current) return;

      try {
        if (!userId) return;

        setInstance(prev => prev ? { ...prev, status: "connected" } : null);

        const list: any[] = await evolution.instances.fetch() as any[];
        const evo = list.find((i: any) => i.name === current.instance_name);
        if (evo) {
          const res = await upsertInstance(evo.name, {
            evolutionInstanceId: evo.id,
            apiToken: evo.token,
            status: "connected",
            phoneNumber: evo.number ?? null,
            ownerJid: evo.ownerJid ?? null,
            profileName: evo.profileName ?? null,
            profilePicUrl: evo.profilePicUrl ?? null,
          });
          if (res.success && res.data && instanceRef.current) setInstance(res.data as any);
        }
      } catch (e) {
        console.error("[WhatsAppSettings] onConnected DB sync failed:", e);
      }
    }, [userId]),
    onDisconnected: useCallback(() => {
      console.log("[WhatsAppSettings] onDisconnected fired");
      const current = instanceRef.current;
      if (!current) return;
      setInstance(prev => prev ? { ...prev, status: "disconnected", phone_number: null, owner_jid: null, profile_name: null } : null);
      upsertInstance(current.instance_name, {
        status: "disconnected",
        phoneNumber: null,
        ownerJid: null,
        profileName: null,
      });
    }, []),
  });

  const qrCode = streamQr || localQr;
  const isConnected = connectionState === "open";

  const stopQrTimers = useCallback(() => {
    if (qrTimerRef.current) clearInterval(qrTimerRef.current);
    if (qrCountdownRef.current) clearInterval(qrCountdownRef.current);
    qrTimerRef.current = null;
    qrCountdownRef.current = null;
  }, []);

  const fetchLocalQr = useCallback(async (instanceName: string) => {
    try {
      const res: any = await evolution.instances.connect(instanceName);
      if (res?.base64) {
        const raw = res.base64;
        setLocalQr(raw.startsWith("data:") ? raw : `data:image/png;base64,${raw}`);
        setQrCountdown(QR_REFRESH_INTERVAL_MS / 1000);
      }
    } catch (e) { console.warn("[WhatsAppSettings] QR fetch failed:", e); }
  }, []);

  const startQrRefresh = useCallback((instanceName: string) => {
    stopQrTimers();
    fetchLocalQr(instanceName);
    setQrCountdown(QR_REFRESH_INTERVAL_MS / 1000);
    qrTimerRef.current = setInterval(() => fetchLocalQr(instanceName), QR_REFRESH_INTERVAL_MS);
    qrCountdownRef.current = setInterval(() => setQrCountdown(c => c > 0 ? c - 1 : 0), 1000);
  }, [fetchLocalQr, stopQrTimers]);

  useEffect(() => () => stopQrTimers(), [stopQrTimers]);

  useEffect(() => {
    if (isConnected) {
      stopQrTimers();
      setLocalQr(null);
    }
  }, [isConnected, stopQrTimers]);

  useEffect(() => {
    if (!instance) return;
    if (connectionState === "open") {
      stopQrTimers();
      setLocalQr(null);
    } else if (connectionState !== "unknown") {
      if (isConnected) return;
      if (!streamQr) {
        startQrRefresh(instance.instance_name);
      }
    }
  }, [connectionState, isConnected, instance, streamQr, startQrRefresh, stopQrTimers]);

  const upsertInstanceToDb = useCallback(async (userId: string, evo: any) => {
    const evoStatus = evo.connectionStatus;
    const dbStatus = evoStatus === "open"
      ? "connected"
      : evoStatus === "close" || evoStatus === "disconnected"
        ? "disconnected"
        : "connecting";

    try {
      const res = await upsertInstance(evo.name, {
        evolutionInstanceId: evo.id,
        apiToken: evo.token,
        status: dbStatus,
        phoneNumber: evo.number ?? null,
        ownerJid: evo.ownerJid ?? null,
        profileName: evo.profileName ?? null,
        profilePicUrl: evo.profilePicUrl ?? null,
      });
      if (res.success && res.data) setInstance(res.data as any);
      return { data: res.data, error: res.success ? null : new Error("Failed to upsert") };
    } catch (error) {
      return { data: null, error };
    }
  }, []);

  const fetchAndSync = useCallback(async () => {
    if (!isLoaded) return;
    if (!userId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await getInstance();
      const dbInst = res.data as unknown as InstanceRecord | null;

      let evoList: any[] = [];
      try {
        evoList = await evolution.instances.fetch() as any[];
      } catch {
        if (dbInst) setInstance(dbInst as any);
        return;
      }

      const instanceName = `user_${userId.replace(/-/g, "").substring(0, 10)}`;
      const evoInst = evoList.find((i: any) => i.name === instanceName);

      if (dbInst && evoInst) {
        console.log("[WhatsAppSettings Sync] DB + Evolution both have instance — syncing");
        await upsertInstanceToDb(userId, evoInst);
      } else if (!dbInst && evoInst) {
        console.log("[WhatsAppSettings Sync] Orphan in Evolution — importing to DB");
        await upsertInstanceToDb(userId, evoInst);
      } else if (dbInst && !evoInst) {
        console.warn("[WhatsAppSettings Sync] Stale DB record detected — cleaning up");
        await deleteInstance(dbInst.instance_name);
        setInstance(null);
        instanceRef.current = null;
      } else {
        setInstance(null);
        instanceRef.current = null;
      }
    } finally {
      setLoading(false);
    }
  }, [upsertInstanceToDb, isLoaded, userId]);

  useEffect(() => { fetchAndSync(); }, [fetchAndSync]);

  const createInstance = async () => {
    setCreating(true);
    setCreatingStep("Sending request to Evolution API…");
    try {
      if (!userId) return;
      const instanceName = `user_${userId.replace(/-/g, "").substring(0, 10)}`;

      let evoInst: any = null;
      try {
        setCreatingStep("Creating WhatsApp instance…");
        const res: any = await evolution.instances.create({ instanceName, qrcode: true, integration: "WHATSAPP-BAILEYS" });
        evoInst = res?.instance ?? res;
      } catch (err: any) {
        if (err.status === 403) {
          console.log("[WhatsAppSettings Create] Instance already exists — fetching details");
        } else {
          throw err;
        }
      }

      if (!evoInst?.token) {
        setCreatingStep("Fetching instance details…");
        const list: any[] = await evolution.instances.fetch() as any[];
        evoInst = list.find((i: any) => i.name === instanceName);
      }

      if (!evoInst) throw new Error("Could not retrieve instance from Evolution API.");

      setCreatingStep("Saving connection details…");
      const resDb = await upsertInstance(evoInst.name, {
        evolutionInstanceId: evoInst.id,
        apiToken: evoInst.token,
        status: evoInst.connectionStatus === "open" ? "connected" : "disconnected",
        phoneNumber: evoInst.number ?? null,
        ownerJid: evoInst.ownerJid ?? null,
        profileName: evoInst.profileName ?? null,
        profilePicUrl: evoInst.profilePicUrl ?? null,
      });

      if (!resDb.success || !resDb.data) throw new Error("Failed to save instance in DB");
      const savedInst = resDb.data as any;

      setInstance(savedInst);
      instanceRef.current = savedInst;
      setCreatingStep("Generating QR code…");

      startQrRefresh(instanceName);

    } catch (err: any) {
      console.error("[WhatsAppSettings Create] failed:", err);
      alert(`Failed to create WhatsApp connection: ${err.message || "Unknown error"}`);
    } finally {
      setCreating(false);
      setCreatingStep("");
    }
  };

  const setAction = (key: string, st: ActionState) =>
    setActionStates(prev => ({ ...prev, [key]: st }));

  const handleRestart = async () => {
    if (!instance) return;
    setAction("restart", "loading");
    try {
      await evolution.instances.restart(instance.instance_name);
      setAction("restart", "success");
      setTimeout(() => setAction("restart", "idle"), 2000);
    } catch {
      setAction("restart", "error");
      setTimeout(() => setAction("restart", "idle"), 2000);
    }
  };

  const handleLogout = async () => {
    if (!instance) return;
    if (!confirm("This will disconnect your WhatsApp number. You'll need to scan a new QR code. Continue?")) return;
    setAction("logout", "loading");
    try {
      await evolution.instances.logout(instance.instance_name);
      setAction("logout", "success");
      setInstance(prev => prev ? { ...prev, status: "disconnected", phone_number: null, owner_jid: null, profile_name: null } : null);
      await upsertInstance(instance.instance_name, {
        status: "disconnected",
        phoneNumber: null,
        ownerJid: null,
        profileName: null,
      });
      setTimeout(() => {
        setAction("logout", "idle");
        startQrRefresh(instance.instance_name);
      }, 1000);
    } catch {
      setAction("logout", "error");
      setTimeout(() => setAction("logout", "idle"), 2000);
    }
  };

  const handleDelete = async () => {
    if (!instance) return;
    if (!confirm(`Permanently delete instance "${instance.instance_name}"? This cannot be undone.`)) return;

    const snapshot = instance;
    setAction("delete", "loading");

    stopQrTimers();
    stopStreamRef.current?.();

    setInstance(null);
    instanceRef.current = null;
    setLocalQr(null);

    try {
      await evolution.instances.delete(snapshot.instance_name);
      await deleteInstance(snapshot.instance_name);
    } catch (err: any) {
      console.error("[WhatsAppSettings Delete] Failed:", err);
      setInstance(snapshot);
      instanceRef.current = snapshot;
      setAction("delete", "error");
      setTimeout(() => setAction("delete", "idle"), 3000);
    }
  };

  const handleSetPresence = async (p: Presence) => {
    if (!instance) return;
    setAction("presence", "loading");
    try {
      await evolution.instances.setPresence({ presence: p }, instance.instance_name);
      setPresence(p);
      setAction("presence", "success");
      setTimeout(() => setAction("presence", "idle"), 2000);
    } catch {
      setAction("presence", "error");
      setTimeout(() => setAction("presence", "idle"), 2000);
    }
  };

  const copyToClipboard = async (value: string, field: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch { /* ignore */ }
  };

  const CopyBtn = ({ value, field }: { value: string; field: string }) => (
    <button
      onClick={() => copyToClipboard(value, field)}
      className="ml-2 p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors flex-shrink-0"
      title="Copy"
    >
      {copiedField === field
        ? <Check className="h-3.5 w-3.5 text-green-500" />
        : <Copy className="h-3.5 w-3.5" />}
    </button>
  );

  const ActionBtn = ({ actionKey, onClick, icon: Icon, label, loadingLabel, className = "" }: {
    actionKey: string; onClick: () => void; icon: any;
    label: string; loadingLabel?: string; className?: string;
  }) => {
    const st = actionStates[actionKey] ?? "idle";
    return (
      <Button variant="outline" onClick={onClick} disabled={st === "loading"}
        className={`flex items-center gap-2 text-[12.5px] ${className}`}>
        {st === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
        {st === "loading" ? (loadingLabel ?? label) : label}
        {st === "success" && <Check className="h-3.5 w-3.5 text-green-500" />}
      </Button>
    );
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between border-b border-[var(--border)]/50 pb-4">
          <div className="h-7 w-52 bg-gray-100 animate-pulse rounded-[6px]" />
          <div className="h-9 w-24 bg-gray-100 animate-pulse rounded-[6px]" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 space-y-4">
            <div className="h-32 bg-gray-100 animate-pulse rounded-[6px]" />
            <div className="h-40 bg-gray-100 animate-pulse rounded-[6px]" />
            <div className="h-28 bg-gray-100 animate-pulse rounded-[6px]" />
          </div>
          <div className="lg:col-span-2">
            <div className="h-64 bg-gray-100 animate-pulse rounded-[6px]" />
          </div>
        </div>
      </div>
    );
  }

  if (!instance) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div className="flex items-start justify-between border-b border-[var(--border)]/50 pb-4">
          <div>
            <h3 className="text-sm font-medium text-[var(--foreground)]">WhatsApp Connection</h3>
            <p className="text-[13px] text-[#6B7280] mt-1">Connect your WhatsApp number to start messaging.</p>
          </div>
        </div>

        {creating ? (
          <div className="border border-[#E5E7EB] rounded-[6px] p-12 text-center flex flex-col items-center bg-white shadow-2xs">
            <div className="relative mb-6">
              <div className="h-16 w-16 bg-primary/10 rounded-full flex items-center justify-center">
                <Smartphone className="h-8 w-8 text-primary" />
              </div>
              <div className="absolute -top-1 -right-1 h-5 w-5 bg-white rounded-full flex items-center justify-center">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              </div>
            </div>
            <h2 className="text-[15px] font-bold text-gray-900 mb-2">Setting up your instance</h2>
            <p className="text-gray-500 text-xs mb-6 max-w-xs leading-relaxed">
              This usually takes 5–15 seconds. Please don't close this page.
            </p>
            <div className="w-full max-w-xs space-y-2 text-left">
              {[
                "Creating WhatsApp instance…",
                "Fetching instance details…",
                "Saving connection details…",
                "Generating QR code…",
              ].map((step) => {
                const steps = [
                  "Creating WhatsApp instance…",
                  "Fetching instance details…",
                  "Saving connection details…",
                  "Generating QR code…",
                ];
                const stepIdx = steps.indexOf(creatingStep);
                const thisIdx = steps.indexOf(step);
                const isDone = stepIdx > thisIdx;
                const isActive = creatingStep === step;
                return (
                  <div key={step} className={`flex items-center gap-2 text-xs py-1 px-2 rounded-md transition-all ${isActive ? "bg-primary/5 text-primary font-medium" : isDone ? "text-green-600" : "text-gray-400"}`}>
                    {isDone
                      ? <Check className="h-3.5 w-3.5 text-green-500 flex-shrink-0" />
                      : isActive
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin flex-shrink-0" />
                        : <span className="h-3.5 w-3.5 rounded-full border border-gray-300 flex-shrink-0 inline-block" />
                    }
                    {step}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 gap-5 bg-white border border-[#E5E7EB] rounded-[6px] shadow-2xs">
            <svg width="80" height="66" viewBox="0 0 80 66" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <rect x="4" y="16" width="72" height="46" rx="4" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="2"/>
              <path d="M4 20L40 44L76 20" stroke="#BFDBFE" strokeWidth="2" strokeLinejoin="round"/>
              <path d="M4 62L32 40" stroke="#BFDBFE" strokeWidth="1.5"/>
              <path d="M76 62L48 40" stroke="#BFDBFE" strokeWidth="1.5"/>
              <circle cx="62" cy="10" r="8" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="1.5"/>
              <path d="M58.5 10L61 12.5L65.5 7" stroke="#60A5FA" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            <div className="text-center space-y-1.5">
              <h2 className="text-[15px] font-semibold text-[var(--foreground)]">No WhatsApp Connection</h2>
              <p className="text-[12.5px] text-[#6B7280] max-w-xs leading-relaxed">
                Create an instance to generate a QR code and link your WhatsApp number.
              </p>
            </div>
            <Button onClick={createInstance} className="h-9 text-[13px] flex items-center gap-1.5 font-semibold">
              <Plus className="h-4 w-4" />
              Create Instance
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between border-b border-[var(--border)]/50 pb-4">
        <div>
          <h3 className="text-sm font-medium text-[var(--foreground)]">WhatsApp Connection</h3>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-[#6B7280] text-[13px]">Manage your primary WhatsApp connection for sending messages.</p>
            {isStreaming && (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-0.5 font-semibold select-none">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live sync active
              </span>
            )}
          </div>
        </div>
        <ActionBtn
          actionKey="refresh"
          onClick={fetchAndSync}
          icon={RefreshCw}
          label="Refresh"
          loadingLabel="Refreshing…"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-2xs">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className={`h-10 w-10 rounded-full flex items-center justify-center ${isConnected ? "bg-green-100" : "bg-yellow-100"}`}>
                  {isConnected ? <Wifi className="h-5 w-5 text-green-600" /> : <WifiOff className="h-5 w-5 text-yellow-600" />}
                </div>
                <div>
                  <p className="text-[13px] font-bold text-gray-900">{isConnected ? "Connected" : "Disconnected"}</p>
                  <p className="text-xs text-gray-400 font-mono">{instance.instance_name}</p>
                </div>
              </div>
              {isConnected ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-50 text-green-700 text-xs font-semibold border border-green-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" /> Live
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-50 text-yellow-700 text-xs font-semibold border border-yellow-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-yellow-400" />
                  {qrCode ? "Awaiting scan" : "Connecting…"}
                </span>
              )}
            </div>

            {isConnected && instance.profile_name && (
              <div className="flex items-center gap-3 p-3 bg-green-50 rounded-[4px] border border-green-200/50">
                {instance.profile_pic_url
                  ? <img src={instance.profile_pic_url} alt="Profile" className="h-9 w-9 rounded-full object-cover" />
                  : <div className="h-9 w-9 rounded-full bg-green-200 flex items-center justify-center"><User className="h-4 w-4 text-green-700" /></div>
                }
                <div>
                  <p className="font-semibold text-green-900 text-sm">{instance.profile_name}</p>
                  {instance.phone_number && <p className="text-xs text-green-600">+{instance.phone_number}</p>}
                </div>
                <CheckCircle className="h-4 w-4 text-green-500 ml-auto" />
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-2xs">
            <h3 className="text-[13px] font-bold text-gray-750 mb-4 flex items-center gap-2">
              <Key className="h-4 w-4 text-gray-400" /> Instance Details
            </h3>
            <div className="space-y-3">
              {[
                { label: "Instance Name", value: instance.instance_name, field: "inst_name", icon: Smartphone },
                { label: "Evolution ID", value: instance.evolution_instance_id, field: "evo_id", icon: Hash },
                { label: "API Token", value: instance.api_token, field: "api_token", icon: Shield },
                { label: "Phone Number", value: instance.phone_number ? `+${instance.phone_number}` : null, field: "phone", icon: Phone },
              ].filter(r => r.value).map(({ label, value, field, icon: Icon }) => (
                <div key={field} className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-0.5 flex items-center gap-1 select-none">
                      <Icon className="h-3 w-3" /> {label}
                    </p>
                    <p className="font-mono text-xs text-gray-700 truncate pr-2 select-text">{value}</p>
                  </div>
                  <CopyBtn value={value!} field={field} />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-2xs">
            <h3 className="text-[13px] font-bold text-gray-750 mb-4 flex items-center gap-2">
              <Signal className="h-4 w-4 text-gray-400" /> Instance Controls
            </h3>

            <div className="mb-4">
              <p className="text-[11px] font-semibold text-gray-500 mb-2 uppercase tracking-wide select-none">Set Presence</p>
              <div className="flex gap-2">
                {(["available", "unavailable"] as Presence[]).map(p => (
                  <button
                    key={p}
                    onClick={() => handleSetPresence(p)}
                    disabled={actionStates.presence === "loading"}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all capitalize cursor-pointer ${
                      presence === p
                        ? p === "available" ? "bg-green-50 border-green-200 text-green-700" : "bg-gray-200 border-gray-300 text-gray-700"
                        : "bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100"
                    }`}
                  >
                    {p === "available" ? <Power className="h-3 w-3" /> : <PowerOff className="h-3 w-3" />}
                    {p}
                  </button>
                ))}
                {actionStates.presence === "loading" && <Loader2 className="h-4 w-4 animate-spin text-gray-400 self-center" />}
                {actionStates.presence === "success" && <Check className="h-4 w-4 text-green-500 self-center" />}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <ActionBtn actionKey="restart" onClick={handleRestart} icon={RotateCcw} label="Restart" loadingLabel="Restarting…" />
              {isConnected && <ActionBtn actionKey="logout" onClick={handleLogout} icon={PowerOff} label="Logout" loadingLabel="Logging out…" />}
            </div>

            <div className="mt-4 pt-4 border-t border-[#E5E7EB]">
              <button
                type="button"
                onClick={() => setShowDangerZone(v => !v)}
                className="text-xs text-red-400 hover:text-red-600 flex items-center gap-1 transition-colors cursor-pointer select-none font-semibold"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Danger Zone
                <ChevronDown className={`h-3 w-3 transition-transform ${showDangerZone ? "rotate-180" : ""}`} />
              </button>
              {showDangerZone && (
                <div className="mt-3 p-3 bg-red-50 border border-red-100 rounded-lg">
                  <p className="text-xs text-red-600 mb-3 leading-relaxed font-semibold">
                    Deleting this instance is permanent and removes it from the Evolution API server.
                  </p>
                  <ActionBtn actionKey="delete" onClick={handleDelete} icon={Trash2} label="Delete Instance" loadingLabel="Deleting…" className="border-red-200 text-red-600 hover:bg-red-50 font-semibold" />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 h-full flex flex-col shadow-2xs">
            <h3 className="text-[13px] font-bold text-gray-750 mb-4 flex items-center gap-2 select-none">
              <QrCode className="h-4 w-4 text-gray-400" />
              {isConnected ? "Connection Status" : "Scan to Connect"}
            </h3>

            {isConnected ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
                <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center">
                  <CheckCircle className="h-8 w-8 text-green-500" />
                </div>
                <p className="text-[15px] font-bold text-gray-900">Phone Linked!</p>
                <p className="text-[12.5px] text-gray-500 leading-relaxed">WhatsApp is connected and ready to send messages.</p>
              </div>
            ) : qrCode ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-4">
                <div className="bg-white p-3 rounded-[6px] border border-[#E5E7EB] shadow-xs">
                  <img src={qrCode} alt="WhatsApp QR Code" className="w-52 h-52 object-contain" />
                </div>

                {!streamQr && (
                  <div className="w-full space-y-1">
                    <div className="flex items-center justify-between text-xs text-gray-400">
                      <span>QR refreshes in</span>
                      <span className="font-mono font-medium text-gray-600">{qrCountdown}s</span>
                    </div>
                    <div className="w-full bg-gray-100 rounded-full h-1.5">
                      <div
                        className="bg-primary h-1.5 rounded-full transition-all duration-1000"
                        style={{ width: `${(qrCountdown / (QR_REFRESH_INTERVAL_MS / 1000)) * 100}%` }}
                      />
                    </div>
                  </div>
                )}

                <ol className="text-xs text-gray-500 space-y-1.5 text-left w-full font-medium leading-relaxed">
                  <li className="flex gap-2"><span className="font-bold text-gray-700">1.</span> Open WhatsApp on your phone</li>
                  <li className="flex gap-2"><span className="font-bold text-gray-700">2.</span> Tap Settings → Linked Devices</li>
                  <li className="flex gap-2"><span className="font-bold text-gray-700">3.</span> Tap "Link a Device" and scan</li>
                </ol>

                <button
                  type="button"
                  onClick={() => fetchLocalQr(instance.instance_name)}
                  className="text-xs text-primary hover:underline flex items-center gap-1 font-semibold cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" /> Refresh QR now
                </button>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                <Loader2 className="animate-spin h-8 w-8" />
                <p className="text-xs font-semibold">Generating QR code…</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
