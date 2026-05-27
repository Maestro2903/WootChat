import { auth } from "@clerk/nextjs/server";
import { Queue } from "bullmq";
import { createClient } from "@supabase/supabase-js";

const connection = {
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
  username: process.env.REDIS_USERNAME || "default",
  password: process.env.REDIS_PASSWORD,
  tls: process.env.REDIS_TLS === "true" ? {} : undefined,
};

function getMessageQueue() {
  return new Queue("message-queue", { connection });
}

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function GET() {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const messageQueue = getMessageQueue();

  try {
    // Use getJobCounts() — a single O(1) Redis HGET command that returns aggregate
    // counts without loading any job payload into memory. Previously, getWaiting() /
    // getActive() etc. downloaded full job objects for every job in the queue,
    // causing OOM crashes when 50k+ jobs accumulated.
    const counts = await messageQueue.getJobCounts(
      "waiting",
      "active",
      "delayed",
      "failed",
      "completed",
      "paused"
    );

    // For per-tenant accuracy on completed/failed, query Supabase message_logs.
    // This is already indexed (owner_id, status) and avoids the Redis payload dump.
    const supabase = getSupabaseAdmin();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [{ count: tenantSent }, { count: tenantFailed }] = await Promise.all([
      supabase
        .from("message_logs")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", userId)
        .eq("status", "sent")
        .gte("sent_at", startOfDay.toISOString()),
      supabase
        .from("message_logs")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", userId)
        .eq("status", "failed"),
    ]);

    const isPaused = await messageQueue.isPaused();

    return Response.json({
      success: true,
      data: {
        // Global queue depth counters (cross-tenant, but safe to display)
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        delayed: counts.delayed ?? 0,
        // Per-tenant accuracy for metrics that matter to the user's view
        completed: tenantSent ?? 0,
        failed: tenantFailed ?? 0,
        paused: isPaused,
      },
    });
  } catch (err: any) {
    console.error("[Queue Stats API] Error querying BullMQ stats:", err.message);
    return Response.json({ error: "Failed to fetch queue stats" }, { status: 500 });
  } finally {
    await messageQueue.close();
  }
}
