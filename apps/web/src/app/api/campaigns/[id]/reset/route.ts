import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { Queue } from "bullmq";

type Params = { params: Promise<{ id: string }> };

const connection = {
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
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

  // Fetch all leads in this campaign to clear their jobs
  const { data: leads } = await supabase
    .from("leads")
    .select("id")
    .eq("campaign_id", id);

  // ── Purge outstanding Redis jobs for this campaign ─────────────────────────
  if (leads && leads.length > 0) {
    const messageQueue = getMessageQueue();
    try {
      for (const lead of leads) {
        // Purge deterministic Job IDs for steps 0 to 20
        for (let step = 0; step <= 20; step++) {
          const jobId = `campaign-${id}-lead-${lead.id}-step-${step}`;
          const singleJobId = `single-lead-${lead.id}-step-${step}`;
          
          try {
            const job = await messageQueue.getJob(jobId);
            if (job) {
              await job.remove();
              console.log(`[Reset] Removed queued campaign job: ${jobId}`);
            }
          } catch (jobErr) {
            console.error(`[Reset] Failed to remove job ${jobId}:`, jobErr);
          }

          try {
            const singleJob = await messageQueue.getJob(singleJobId);
            if (singleJob) {
              await singleJob.remove();
              console.log(`[Reset] Removed single run job: ${singleJobId}`);
            }
          } catch (jobErr) {
            console.error(`[Reset] Failed to remove job ${singleJobId}:`, jobErr);
          }
        }
      }
    } catch (qErr) {
      console.error("[Reset] Failed to connect and clean up Redis queue jobs:", qErr);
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
