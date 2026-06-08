/**
 * GET /api/health
 *
 * Real infrastructure health check endpoint.
 *
 * Replaces the hardcoded mock that always returned { status: 'ok', evolution: { connected: true } }.
 * Performs genuine async checks against each dependency and returns structured state.
 *
 * Checks performed (in parallel):
 *  1. Database connectivity  — lightweight Supabase row count via service role
 *  2. Evolution API reachability — fetch /instance/fetchInstances with 5s timeout
 *  3. Tenant instance state   — this user's whatsapp_instances.status from DB
 *
 * Health states:
 *  - healthy     All systems operational
 *  - degraded    Evolution API reachable but instance disconnected
 *  - disconnected Evolution API unreachable OR database failure
 *
 * Authentication: Requires a valid Clerk session. The DB check uses the service
 * role key (server-side only) so RLS does not interfere.
 */

import { auth } from "@clerk/nextjs/server";
import { createClient } from "@supabase/supabase-js";

const HEALTH_TIMEOUT_MS = 5000;

const healthCache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL_MS = 15000; // 15 seconds cache

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface HealthResult {
  status: "healthy" | "degraded" | "disconnected";
  evolution: {
    connected: boolean;
    reachable: boolean;
    state: string;
    latencyMs?: number;
  };
  database: {
    connected: boolean;
    latencyMs?: number;
  };
  instance: {
    exists: boolean;
    status: string | null;
    instanceName: string | null;
  };
  checkedAt: string;
}

// ── Check 1: Database connectivity ──────────────────────────────────────────
async function checkDatabase(supabase: ReturnType<typeof getSupabaseAdmin>): Promise<{
  connected: boolean;
  latencyMs?: number;
}> {
  const t0 = Date.now();
  try {
    // Minimal read that touches the DB without touching any user data
    const { error } = await supabase
      .from("campaigns")
      .select("id", { count: "exact", head: true })
      .limit(1)
      .abortSignal(AbortSignal.timeout(HEALTH_TIMEOUT_MS));

    if (error) {
      console.warn("[Health] DB check failed:", error.message);
      return { connected: false };
    }
    return { connected: true, latencyMs: Date.now() - t0 };
  } catch (err: any) {
    console.warn("[Health] DB check threw:", err.message);
    return { connected: false };
  }
}

// ── Check 2: Evolution API reachability ─────────────────────────────────────
async function checkEvolutionAPI(): Promise<{
  reachable: boolean;
  latencyMs?: number;
}> {
  const apiUrl = process.env.EVOLUTION_API_URL;
  const globalKey = process.env.EVOLUTION_GLOBAL_KEY || process.env.EVOLUTION_API_KEY;

  if (!apiUrl || !globalKey) {
    console.warn("[Health] Evolution API env vars missing");
    return { reachable: false };
  }

  const t0 = Date.now();
  try {
    const res = await fetch(`${apiUrl}/instance/fetchInstances`, {
      headers: { apikey: globalKey },
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    // 200 or 401 both indicate the server is alive; anything else or network error = unreachable
    const reachable = res.status < 500;
    return { reachable, latencyMs: Date.now() - t0 };
  } catch (err: any) {
    console.warn("[Health] Evolution API check threw:", err.message);
    return { reachable: false };
  }
}

// ── Check 3: Tenant instance state ──────────────────────────────────────────
async function checkTenantInstance(
  userId: string,
  supabase: ReturnType<typeof getSupabaseAdmin>
): Promise<{
  exists: boolean;
  status: string | null;
  instanceName: string | null;
  evolutionState: string;
}> {
  try {
    const { data: instance } = await supabase
      .from("whatsapp_instances")
      .select("instance_name, status")
      .eq("user_id", userId)
      .maybeSingle();

    if (!instance) {
      return { exists: false, status: null, instanceName: null, evolutionState: "not_provisioned" };
    }

    const isConnected = instance.status === "connected";

    // If instance record says connected, do a fast live state check via Evolution API
    let evolutionState = instance.status ?? "unknown";
    if (isConnected) {
      const apiUrl = process.env.EVOLUTION_API_URL;
      const apiKey = process.env.EVOLUTION_API_KEY;
      if (apiUrl && apiKey && instance.instance_name) {
        try {
          const res = await fetch(
            `${apiUrl}/instance/connectionState/${encodeURIComponent(instance.instance_name)}`,
            {
              headers: { apikey: apiKey },
              signal: AbortSignal.timeout(4000),
            }
          );
          if (res.ok) {
            const data = await res.json();
            evolutionState = data?.instance?.state || data?.state || evolutionState;
          } else if (res.status === 404) {
            evolutionState = "not_found";
          }
        } catch {
          // Non-fatal: use DB status as fallback
        }
      }
    }

    return {
      exists: true,
      status: instance.status,
      instanceName: instance.instance_name,
      evolutionState,
    };
  } catch (err: any) {
    console.warn("[Health] Instance check threw:", err.message);
    return { exists: false, status: null, instanceName: null, evolutionState: "error" };
  }
}

export async function GET(): Promise<Response> {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = Date.now();
  const cached = healthCache.get(userId);
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return Response.json({ success: true, data: cached.data });
  }

  const supabase = getSupabaseAdmin();

  // Run all checks in parallel for minimum latency
  const [dbResult, evoApiResult, instanceResult] = await Promise.all([
    checkDatabase(supabase),
    checkEvolutionAPI(),
    checkTenantInstance(userId, supabase),
  ]);

  // ── Derive overall status ────────────────────────────────────────────────
  // healthy     = DB ok + Evolution reachable + instance connected
  // degraded    = DB ok + Evolution reachable + instance not connected (or not provisioned)
  // disconnected = DB failure OR Evolution API unreachable
  let overallStatus: "healthy" | "degraded" | "disconnected";

  if (!dbResult.connected || !evoApiResult.reachable) {
    overallStatus = "disconnected";
  } else if (instanceResult.evolutionState === "open") {
    overallStatus = "healthy";
  } else {
    overallStatus = "degraded";
  }

  const result: HealthResult = {
    status: overallStatus,
    evolution: {
      connected: instanceResult.evolutionState === "open",
      reachable: evoApiResult.reachable,
      state: instanceResult.evolutionState,
      latencyMs: evoApiResult.latencyMs,
    },
    database: {
      connected: dbResult.connected,
      latencyMs: dbResult.latencyMs,
    },
    instance: {
      exists: instanceResult.exists,
      status: instanceResult.status,
      instanceName: instanceResult.instanceName,
    },
    checkedAt: new Date().toISOString(),
  };

  healthCache.set(userId, { data: result, timestamp: now });

  // Return 200 always — the caller inspects `status` field.
  // 503 would cause the frontend to mishandle the JSON body.
  return Response.json({ success: true, data: result });
}
