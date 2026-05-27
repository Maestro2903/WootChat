/**
 * POST /api/campaigns/[id]/reset
 *
 * Resets a campaign to draft state.
 *
 * HARDENING (pre-launch):
 *  - Fetches actual campaign step numbers from DB instead of hardcoding 0–20.
 *  - Purges job IDs for ALL discovered steps, not just the first 21.
 *  - Second-pass scan: iterates delayed + waiting jobs and removes any that
 *    match the campaign's ID prefix — catches orphaned jobs from unusual
 *    step numbering schemes or direct Redis injections.
 *  - Cleans both deterministic "campaign-" and "single-lead-" job ID formats.
 */

import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { Queue } from "bullmq";

type Params = { params: Promise<{ id: string }> };

const connection = {
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
  username: process.env.REDIS_USERNAME || "default",
  password: process.env.REDIS_PASSWORD,
  tls: process.env.REDIS_TLS === "true" ? {} : undefined,
};

function getMessageQueue() {
  return new Queue("message-queue", {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  });
}

export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const authError = null;

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: campaign, error: fetchError } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (fetchError || !campaign) {
    return Response.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Fetch all leads in this campaign
  const { data: leads } = await supabase
    .from("leads")
    .select("id")
    .eq("campaign_id", id);

  // ── PHASE 3: Dynamic step discovery ───────────────────────────────────────
  // Fetch actual campaign_steps to know the real step range.
  // This replaces the hardcoded 0–20 loop which left orphaned jobs for
  // campaigns with more than 21 steps.
  const { data: campaignSteps } = await supabase
    .from("campaign_steps")
    .select("step_number")
    .eq("campaign_id", id)
    .order("step_number", { ascending: true });

  // Build the set of step numbers to purge from. Always include steps 0–20 as a
  // safety floor (covers legacy single-step campaigns with no campaign_steps rows),
  // then union in any discovered step numbers.
  const discoveredSteps = new Set<number>(
    (campaignSteps ?? []).map((s: { step_number: number }) => s.step_number)
  );
  // Ensure we always cover step 0 even if no campaign_steps rows exist
  for (let i = 0; i <= Math.max(20, Math.max(0, ...(discoveredSteps.size ? [...discoveredSteps] : [0]))); i++) {
    discoveredSteps.add(i);
  }
  const stepNumbers = [...discoveredSteps];

  console.log(
    `[Reset] Campaign ${id}: purging jobs for ${stepNumbers.length} step(s) ` +
    `across ${(leads ?? []).length} lead(s). Steps: [${stepNumbers.join(', ')}]`
  );

  // ── Purge deterministic job IDs for all leads × all steps ───────────────
  if (leads && leads.length > 0) {
    const messageQueue = getMessageQueue();
    let removedCount = 0;
    let errorCount = 0;

    try {
      // Pass 1: Remove known deterministic job IDs
      for (const lead of leads) {
        for (const step of stepNumbers) {
          const jobIds = [
            `campaign-${id}-lead-${lead.id}-step-${step}`,
            `single-lead-${lead.id}-step-${step}`,
          ];

          for (const jobId of jobIds) {
            try {
              const job = await messageQueue.getJob(jobId);
              if (job) {
                await job.remove();
                removedCount++;
                console.log(`[Reset] Removed job: ${jobId}`);
              }
            } catch (jobErr: any) {
              errorCount++;
              console.error(`[Reset] Failed to remove job ${jobId}:`, jobErr?.message ?? jobErr);
            }
          }
        }
      }

      // Pass 2: Broad scan of delayed + waiting jobs for this campaign prefix.
      // This catches any jobs that slipped through pass 1 (e.g. unusual job ID
      // formats, jobs added by external tooling, or step numbers beyond the
      // DB-persisted range).
      try {
        const campaignJobPrefix = `campaign-${id}-`;
        const [delayedJobs, waitingJobs] = await Promise.all([
          messageQueue.getJobs(['delayed']),
          messageQueue.getJobs(['waiting']),
        ]);

        const broadScanJobs = [...delayedJobs, ...waitingJobs];
        for (const job of broadScanJobs) {
          if (job.id && job.id.startsWith(campaignJobPrefix)) {
            try {
              await job.remove();
              removedCount++;
              console.log(`[Reset] Broad-scan removed orphaned job: ${job.id}`);
            } catch (scanErr: any) {
              errorCount++;
              console.error(`[Reset] Broad-scan failed to remove job ${job.id}:`, scanErr?.message ?? scanErr);
            }
          }
        }
      } catch (scanErr: any) {
        // Non-fatal — pass 1 already handles the common cases
        console.warn(`[Reset] Broad-scan encountered an error (non-fatal):`, scanErr?.message ?? scanErr);
      }

      console.log(
        `[Reset] Queue cleanup complete: removed=${removedCount} errors=${errorCount}`
      );
    } catch (qErr: any) {
      console.error("[Reset] Failed to connect to Redis queue for cleanup:", qErr?.message ?? qErr);
    } finally {
      await messageQueue.close();
    }
  }

  // Reset all leads back to pending, clearing all automation tracking fields
  const { error: leadsError } = await supabase
    .from("leads")
    .update({
      status: "pending",
      last_sent_at: null,
      last_message_at: null,
      error_message: null,
      current_step_number: 0,
      next_scheduled_at: null,
      completed_at: null,
      stopped_reason: null,
      replied_at: null,
    })
    .eq("campaign_id", id);

  if (leadsError) {
    return Response.json({ error: leadsError.message }, { status: 500 });
  }

  // Delete all message logs for leads in this campaign
  if (leads && leads.length > 0) {
    await supabase
      .from("message_logs")
      .delete()
      .in("lead_id", leads.map((l) => l.id));
  }

  // Set campaign back to draft
  const { error: campaignError } = await supabase
    .from("campaigns")
    .update({ status: "draft" })
    .eq("id", id);

  if (campaignError) {
    return Response.json({ error: campaignError.message }, { status: 500 });
  }

  return Response.json({ success: true, data: { campaignId: id, status: "draft", reset: true } });
}
