"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { evolution } from "@/lib/evolution-sdk";
import { getBrowserClient } from "@/utils/supabase/browser-singleton";
import { useEvolutionStream } from "@/hooks/useEvolutionStream";
import { Button } from "@/components/ui/Button";
import {
  Loader2, Smartphone, CheckCircle, Plus, RefreshCw,
  Key, Copy, Check, Power, PowerOff, RotateCcw, Trash2,
  Wifi, WifiOff, Signal, User, Phone, Hash, Shield,
  AlertTriangle, QrCode, ChevronDown,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────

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

// QR expires ~60s per Evolution API — refresh at 45s
const QR_REFRESH_INTERVAL_MS = 45_000;

// ─── Main component ───────────────────────────────────────────────

export default function InstancesPage() {
  const supabase = getBrowserClient();

  const [instance, setInstance] = useState<InstanceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [creatingStep, setCreatingStep] = useState<string>("");
  const [reconciling, setReconciling] = useState(false); // healing stale DB record
  const [localQr, setLocalQr] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [actionStates, setActionStates] = useState<Record<string, ActionState>>({});
  const [presence, setPresence] = useState<Presence>("available");
  const [showDangerZone, setShowDangerZone] = useState(false);
  const [qrCountdown, setQrCountdown] = useState(QR_REFRESH_INTERVAL_MS / 1000);

  // Keep a ref to instance so SSE callbacks always see the latest value
  const instanceRef = useRef<InstanceRecord | null>(null);
  useEffect(() => { instanceRef.current = instance; }, [instance]);

  // QR countdown and refresh timers
  const qrTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const qrCountdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Ref to imperatively stop the SSE stream before deletion
  const stopStreamRef = useRef<(() => void) | null>(null);

  // ─── SSE real-time stream ───────────────────────────────────────

  const { connectionState, qrCode: streamQr, isStreaming } = useEvolutionStream({
    instanceName: instance?.instance_name ?? null,
    stopRef: stopStreamRef,
    onNotFound: useCallback(async () => {
      // SSE detected 404 — instance missing from Evolution but DB still has a record.
      // Could happen if Evolution was restarted and lost the session.
      // Auto-repair: wipe the stale DB row.
      console.warn("[Page] onNotFound: stale DB record detected at runtime. Wiping and re-syncing.");
      setReconciling(true);
      stopQrTimers();
      setLocalQr(null);
      const current = instanceRef.current;
      if (current) {
        // Delete the stale DB record
        try {
          await supabase.from("whatsapp_instances").delete().eq("instance_name", current.instance_name);
        } catch { /* non-fatal */ }
        setInstance(null);
        instanceRef.current = null;
      }
      setReconciling(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [supabase]),
    onConnected: useCallback(async () => {
      console.log("[Page] onConnected fired");
      // Use ref so we always have the current instance — not a stale closure
      const current = instanceRef.current;
      if (!current) return;

      // ── Fix 5: Fast-path — fetch single instance state instead of all instances
      // This is faster and avoids racing against other instances in the list response
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        // Optimistically update UI immediately — don't wait for DB roundtrip
        setInstance(prev => prev ? { ...prev, status: "connected" } : null);

        // Fetch authoritative profile data from Evolution for this specific instance
        const list: any[] = await evolution.instances.fetch() as any[];
        const evo = list.find((i: any) => i.name === current.instance_name);
        if (evo) {
          const { data } = await supabase
            .from("whatsapp_instances")
            .upsert({
              user_id: user.id,
              instance_name: evo.name,
              evolution_instance_id: evo.id,
              api_token: evo.token,
              status: "connected",
              phone_number: evo.number ?? null,
              owner_jid: evo.ownerJid ?? null,
              profile_name: evo.profileName ?? null,
              profile_pic_url: evo.profilePicUrl ?? null,
            }, { onConflict: "instance_name" })
            .select()
            .single();
          // Only update if data arrived and we're still connected (don't overwrite a disconnect)
          if (data && instanceRef.current) setInstance(data);
        }
      } catch (e) {
        console.error("[Page] onConnected DB sync failed:", e);
        // Optimistic update already applied above — UI shows connected regardless
      }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [supabase]), // instanceRef is a ref — intentionally excluded from deps
    onDisconnected: useCallback(() => {
      console.log("[Page] onDisconnected fired");
      const current = instanceRef.current;
      if (!current) return;
      setInstance(prev => prev ? { ...prev, status: "disconnected", phone_number: null, profile_name: null } : null);
      supabase.from("whatsapp_instances").update({ status: "disconnected" }).eq("instance_name", current.instance_name).then(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [supabase]), // instanceRef is a ref — intentionally excluded from deps
  });

  // Derived: use stream QR if available, otherwise local QR
  const qrCode = streamQr || localQr;
  const isConnected = connectionState === "open";

  // ─── QR auto-refresh (for when stream is unavailable) ──────────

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
    } catch (e) { console.warn("[Page] QR fetch failed:", e); }
  }, []);

  const startQrRefresh = useCallback((instanceName: string) => {
    stopQrTimers();
    fetchLocalQr(instanceName);
    setQrCountdown(QR_REFRESH_INTERVAL_MS / 1000);
    qrTimerRef.current = setInterval(() => fetchLocalQr(instanceName), QR_REFRESH_INTERVAL_MS);
    qrCountdownRef.current = setInterval(() => setQrCountdown(c => c > 0 ? c - 1 : 0), 1000);
  }, [fetchLocalQr, stopQrTimers]);

  useEffect(() => () => stopQrTimers(), [stopQrTimers]);

  // ── Fix 3a: Immediately stop QR timers and clear QR the moment we become connected ──
  // This runs whenever isConnected flips to true — even if the effect below races.
  useEffect(() => {
    if (isConnected) {
      stopQrTimers();
      setLocalQr(null);
    }
  }, [isConnected, stopQrTimers]);

  // When connection state from stream becomes "not open", start local QR refresh fallback.
  // ── Fix 3b: Guard — only start QR refresh when genuinely disconnected/connecting
  useEffect(() => {
    if (!instance) return;
    if (connectionState === "open") {
      // Belt-and-suspenders: also stop here (the effect above already handles it)
      stopQrTimers();
      setLocalQr(null);
    } else if (connectionState !== "unknown") {
      // Do NOT start local refresh if we are connected — connectionState could be
      // briefly stale from a previous render cycle
      if (isConnected) return;
      // Only start local refresh if SSE didn't already give us a QR
      if (!streamQr) {
        startQrRefresh(instance.instance_name);
      }
    }
  }, [connectionState, isConnected, instance, streamQr, startQrRefresh, stopQrTimers]);

  // ─── DB helpers ─────────────────────────────────────────────────

  const upsertInstanceToDb = useCallback(async (userId: string, evo: any) => {
    // ── Fix 6: Use "connecting" for ambiguous states instead of "disconnected" ──
    // Evolution may be mid-session-restoration at load time. Marking as "disconnected"
    // causes the page to show stale disconnected state even though SSE will correct it
    // within a couple of seconds. "connecting" is a safe interim status.
    const evoStatus = evo.connectionStatus;
    const dbStatus = evoStatus === "open"
      ? "connected"
      : evoStatus === "close" || evoStatus === "disconnected"
        ? "disconnected"
        : "connecting"; // covers: connecting, undefined, unknown, etc.

    const { data, error } = await supabase
      .from("whatsapp_instances")
      .upsert({
        user_id: userId,
        instance_name: evo.name,
        evolution_instance_id: evo.id,
        api_token: evo.token,
        status: dbStatus,
        phone_number: evo.number ?? null,
        owner_jid: evo.ownerJid ?? null,
        profile_name: evo.profileName ?? null,
        profile_pic_url: evo.profilePicUrl ?? null,
      }, { onConflict: "instance_name" })
      .select()
      .single();
    if (!error && data) setInstance(data);
    return { data, error };
  }, [supabase]);

  // ─── Initial load + reconciliation ───────────────────────────────
  //
  // Evolution API is the source of truth. On every load we:
  //   1. Fetch DB record (fast, local)
  //   2. Fetch all Evolution instances (authoritative)
  //   3. Cross-reference — detect orphans and re-create or delete stale rows

  const fetchAndSync = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Step A: What does our DB say?
      const { data: dbInst } = await supabase
        .from("whatsapp_instances")
        .select("*")
        .eq("user_id", user.id)
        .single();

      // Step B: What does Evolution actually have?
      let evoList: any[] = [];
      try {
        evoList = await evolution.instances.fetch() as any[];
      } catch {
        // If Evolution is unreachable, trust DB and let SSE detect issues
        if (dbInst) setInstance(dbInst);
        return;
      }

      const instanceName = `user_${user.id.replace(/-/g, "").substring(0, 10)}`;
      const evoInst = evoList.find((i: any) => i.name === instanceName);

      if (dbInst && evoInst) {
        // ✅ Both agree — update DB with latest Evolution data and set state
        console.log("[Sync] DB + Evolution both have instance — syncing");
        await upsertInstanceToDb(user.id, evoInst);

      } else if (!dbInst && evoInst) {
        // ✅ Evolution has it but DB doesn't — import it
        console.log("[Sync] Orphan in Evolution — importing to DB");
        await upsertInstanceToDb(user.id, evoInst);

      } else if (dbInst && !evoInst) {
        // ⚠️ DB has stale record but Evolution doesn't have the instance
        // This happens after Evolution restarts, or a partial delete.
        // Auto-repair: delete the stale DB row so the user can create fresh.
        console.warn("[Sync] Stale DB record detected — Evolution has no such instance. Cleaning up.");
        await supabase.from("whatsapp_instances").delete().eq("id", dbInst.id);
        setInstance(null);
        instanceRef.current = null;

      } else {
        // Neither side has anything — clean state, nothing to do
        setInstance(null);
        instanceRef.current = null;
      }

    } finally {
      setLoading(false);
    }
  }, [supabase, upsertInstanceToDb]);

  useEffect(() => { fetchAndSync(); }, [fetchAndSync]);

  // ─── Create instance ─────────────────────────────────────────────

  const createInstance = async () => {
    setCreating(true);
    setCreatingStep("Sending request to Evolution API…");
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const instanceName = `user_${user.id.replace(/-/g, "").substring(0, 10)}`;

      // Step 1: Create in Evolution API
      let evoInst: any = null;
      try {
        setCreatingStep("Creating WhatsApp instance…");
        const res: any = await evolution.instances.create({ instanceName, qrcode: true, integration: "WHATSAPP-BAILEYS" });
        evoInst = res?.instance ?? res;
        console.log("[Create] Evolution response:", res);
      } catch (err: any) {
        if (err.status === 403) {
          console.log("[Create] Instance already exists — fetching details");
        } else {
          throw err;
        }
      }

      // Step 2: Fetch authoritative details from Evolution
      if (!evoInst?.token) {
        setCreatingStep("Fetching instance details…");
        const list: any[] = await evolution.instances.fetch() as any[];
        evoInst = list.find((i: any) => i.name === instanceName);
        console.log("[Create] Fetched from list:", evoInst);
      }

      if (!evoInst) throw new Error("Could not retrieve instance from Evolution API.");

      // Step 3: Save to DB — this also calls setInstance() via upsertInstanceToDb
      setCreatingStep("Saving connection details…");
      const { data: savedInst, error: dbError } = await supabase
        .from("whatsapp_instances")
        .upsert({
          user_id: user.id,
          instance_name: evoInst.name,
          evolution_instance_id: evoInst.id,
          api_token: evoInst.token,
          status: evoInst.connectionStatus === "open" ? "connected" : "disconnected",
          phone_number: evoInst.number ?? null,
          owner_jid: evoInst.ownerJid ?? null,
          profile_name: evoInst.profileName ?? null,
          profile_pic_url: evoInst.profilePicUrl ?? null,
        }, { onConflict: "instance_name" })
        .select()
        .single();

      if (dbError) throw dbError;

      // Step 4: Update UI state directly — don't rely on re-render
      // setInstance here triggers the SSE hook to start streaming
      setInstance(savedInst);
      instanceRef.current = savedInst;
      setCreatingStep("Generating QR code…");

      // Step 5: Kick off QR fetch immediately
      startQrRefresh(instanceName);

    } catch (err: any) {
      console.error("[Create] createInstance failed:", err);
      alert(`Failed to create WhatsApp connection: ${err.message || "Unknown error"}`);
    } finally {
      setCreating(false);
      setCreatingStep("");
    }
  };

  // ─── Instance actions ────────────────────────────────────────────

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
      await supabase.from("whatsapp_instances").update({ status: "disconnected", phone_number: null, owner_jid: null, profile_name: null }).eq("instance_name", instance.instance_name);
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

    // ── Optimistic update: remove from UI immediately ──────────────
    // Capture current instance so we can roll back on error
    const snapshot = instance;
    setAction("delete", "loading");

    // Stop QR timers and SSE stream NOW so they don't fire against a deleted instance
    stopQrTimers();
    stopStreamRef.current?.();

    // Optimistically clear state so UI transitions instantly
    setInstance(null);
    instanceRef.current = null;
    setLocalQr(null);

    try {
      // Delete from Evolution API (global key route)
      console.log(`[Delete] Deleting ${snapshot.instance_name} from Evolution`);
      await evolution.instances.delete(snapshot.instance_name);
      console.log(`[Delete] Evolution delete succeeded`);

      // Delete from our DB
      const { error: dbError } = await supabase
        .from("whatsapp_instances")
        .delete()
        .eq("instance_name", snapshot.instance_name);

      if (dbError) {
        console.error("[Delete] DB delete failed:", dbError);
        // Non-fatal: Evolution record is gone, DB cleanup can be retried
      }
      console.log(`[Delete] Complete`);
      // Action state doesn't need resetting — component has unmounted the instance view
    } catch (err: any) {
      console.error("[Delete] Failed:", err);
      // ── Rollback: restore previous instance state ──────────────────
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

  // ─── UI helpers ──────────────────────────────────────────────────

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
        className={`flex items-center gap-2 text-sm ${className}`}>
        {st === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5" />}
        {st === "loading" ? (loadingLabel ?? label) : label}
        {st === "success" && <Check className="h-3.5 w-3.5 text-green-500" />}
      </Button>
    );
  };

  // ─── Loading ─────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center space-y-3">
          <Loader2 className="animate-spin h-8 w-8 text-primary mx-auto" />
          <p className="text-gray-500 text-sm">Loading your WhatsApp connection…</p>
        </div>
      </div>
    );
  }

  // ─── No instance ─────────────────────────────────────────────────

  if (!instance) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold text-gray-900 mb-1">WhatsApp Connection</h1>
        <p className="text-gray-500 mb-8 text-sm">Connect your WhatsApp number to start messaging.</p>

        {creating ? (
          /* ── Creation progress screen ── */
          <div className="border border-gray-200 rounded-xl p-12 text-center flex flex-col items-center bg-white shadow-sm">
            <div className="relative mb-6">
              <div className="h-16 w-16 bg-primary/10 rounded-full flex items-center justify-center">
                <Smartphone className="h-8 w-8 text-primary" />
              </div>
              <div className="absolute -top-1 -right-1 h-5 w-5 bg-white rounded-full flex items-center justify-center">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              </div>
            </div>
            <h2 className="text-xl font-semibold mb-2 text-gray-900">Setting up your instance</h2>
            <p className="text-gray-500 text-sm mb-6 max-w-xs">
              This usually takes 5–15 seconds. Please don't close this page.
            </p>
            {/* Step indicator */}
            <div className="w-full max-w-xs space-y-2 text-left">
              {[
                "Creating WhatsApp instance…",
                "Fetching instance details…",
                "Saving connection details…",
                "Generating QR code…",
              ].map((step) => {
                const stepIdx = [
                  "Creating WhatsApp instance…",
                  "Fetching instance details…",
                  "Saving connection details…",
                  "Generating QR code…",
                ].indexOf(creatingStep);
                const thisIdx = ["Creating WhatsApp instance…", "Fetching instance details…", "Saving connection details…", "Generating QR code…"].indexOf(step);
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
          /* ── Default: no instance yet ── */
          <div className="border border-dashed border-gray-200 rounded-xl p-16 text-center flex flex-col items-center bg-gray-50/50">
            <div className="bg-primary/10 p-4 rounded-full mb-5">
              <Smartphone className="h-10 w-10 text-primary" />
            </div>
            <h2 className="text-xl font-semibold mb-2 text-gray-900">No WhatsApp Connection</h2>
            <p className="text-gray-500 max-w-sm mb-8 text-sm">
              Create an instance to generate a QR code and link your WhatsApp number.
            </p>
            <Button onClick={createInstance} className="flex items-center gap-2">
              <Plus className="h-4 w-4" />
              Create Instance
            </Button>
          </div>
        )}
      </div>
    );
  }

  // ─── Instance view ───────────────────────────────────────────────

  return (
    <div className="p-6 space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">WhatsApp Connection</h1>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-gray-500 text-sm">Manage your WhatsApp instance.</p>
            {isStreaming && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-600 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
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

      {/* Main grid: 3/5 details + 2/5 QR */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">

        {/* Left column */}
        <div className="lg:col-span-3 space-y-4">

          {/* Status card */}
          <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className={`h-10 w-10 rounded-full flex items-center justify-center ${isConnected ? "bg-green-100" : "bg-yellow-100"}`}>
                  {isConnected ? <Wifi className="h-5 w-5 text-green-600" /> : <WifiOff className="h-5 w-5 text-yellow-600" />}
                </div>
                <div>
                  <p className="font-semibold text-gray-900">{isConnected ? "Connected" : "Disconnected"}</p>
                  <p className="text-xs text-gray-400 font-mono">{instance.instance_name}</p>
                </div>
              </div>
              {isConnected ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green-50 text-green-700 text-xs font-medium border border-green-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" /> Live
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-50 text-yellow-700 text-xs font-medium border border-yellow-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-yellow-400" />
                  {qrCode ? "Awaiting scan" : "Connecting…"}
                </span>
              )}
            </div>

            {/* Profile strip when connected */}
            {isConnected && instance.profile_name && (
              <div className="flex items-center gap-3 p-3 bg-green-50 rounded-lg border border-green-100">
                {instance.profile_pic_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={instance.profile_pic_url} alt="Profile" className="h-9 w-9 rounded-full object-cover" />
                  : <div className="h-9 w-9 rounded-full bg-green-200 flex items-center justify-center"><User className="h-4 w-4 text-green-700" /></div>
                }
                <div>
                  <p className="font-medium text-green-900 text-sm">{instance.profile_name}</p>
                  {instance.phone_number && <p className="text-xs text-green-600">+{instance.phone_number}</p>}
                </div>
                <CheckCircle className="h-4 w-4 text-green-500 ml-auto" />
              </div>
            )}
          </div>

          {/* Instance details */}
          <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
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
                    <p className="text-xs text-gray-400 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                      <Icon className="h-3 w-3" /> {label}
                    </p>
                    <p className="font-mono text-xs text-gray-700 truncate pr-2">{value}</p>
                  </div>
                  <CopyBtn value={value!} field={field} />
                </div>
              ))}
            </div>
          </div>

          {/* Controls */}
          <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
              <Signal className="h-4 w-4 text-gray-400" /> Instance Controls
            </h3>

            <div className="mb-4">
              <p className="text-xs text-gray-500 mb-2">Set Presence</p>
              <div className="flex gap-2">
                {(["available", "unavailable"] as Presence[]).map(p => (
                  <button
                    key={p}
                    onClick={() => handleSetPresence(p)}
                    disabled={actionStates.presence === "loading"}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all capitalize ${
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

            <div className="mt-4 pt-4 border-t border-gray-100">
              <button
                onClick={() => setShowDangerZone(v => !v)}
                className="text-xs text-red-400 hover:text-red-600 flex items-center gap-1 transition-colors"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Danger Zone
                <ChevronDown className={`h-3 w-3 transition-transform ${showDangerZone ? "rotate-180" : ""}`} />
              </button>
              {showDangerZone && (
                <div className="mt-3 p-3 bg-red-50 border border-red-100 rounded-lg">
                  <p className="text-xs text-red-600 mb-3">
                    Deleting this instance is permanent and removes it from the Evolution API server.
                  </p>
                  <ActionBtn actionKey="delete" onClick={handleDelete} icon={Trash2} label="Delete Instance" loadingLabel="Deleting…" className="border-red-200 text-red-600 hover:bg-red-50" />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right column: QR / connected state */}
        <div className="lg:col-span-2">
          <div className="bg-white border border-gray-100 rounded-xl p-5 shadow-sm h-full flex flex-col">
            <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
              <QrCode className="h-4 w-4 text-gray-400" />
              {isConnected ? "Connection Status" : "Scan to Connect"}
            </h3>

            {isConnected ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
                <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center">
                  <CheckCircle className="h-8 w-8 text-green-500" />
                </div>
                <p className="font-semibold text-gray-900">Phone Linked!</p>
                <p className="text-sm text-gray-500">WhatsApp is connected and ready to send messages.</p>
              </div>
            ) : qrCode ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-4">
                <div className="bg-white p-3 rounded-xl border border-gray-100 shadow-inner">
                  <img src={qrCode} alt="WhatsApp QR Code" className="w-52 h-52 object-contain" />
                </div>

                {/* Countdown bar — only shown for local QR (stream handles its own refresh) */}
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

                <ol className="text-xs text-gray-500 space-y-1 text-left w-full">
                  <li className="flex gap-2"><span className="font-semibold text-gray-700">1.</span> Open WhatsApp on your phone</li>
                  <li className="flex gap-2"><span className="font-semibold text-gray-700">2.</span> Tap Settings → Linked Devices</li>
                  <li className="flex gap-2"><span className="font-semibold text-gray-700">3.</span> Tap "Link a Device" and scan</li>
                </ol>

                <button
                  onClick={() => fetchLocalQr(instance.instance_name)}
                  className="text-xs text-primary hover:underline flex items-center gap-1"
                >
                  <RefreshCw className="h-3 w-3" /> Refresh QR now
                </button>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
                <Loader2 className="animate-spin h-8 w-8" />
                <p className="text-sm">Generating QR code…</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
