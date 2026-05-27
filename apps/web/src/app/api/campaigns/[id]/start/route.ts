import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { Queue } from "bullmq";

// Inline type to avoid workspace package resolution in Next.js API routes
interface SendMessageJobData {
  leadId: string;
  campaignId: string;
  ownerId: string;
  businessName: string;
  phoneNumber: string;
  messageTemplate: string;
  mediaUrl: string | null;
  mediaType: string | null;
  dailyLimit: number;
  minDelay: number;
  maxDelay: number;
  stepNumber: number;
  stepId?: string;
  isSingleSend?: boolean;
}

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

function randomBetween(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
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
    .select("status, daily_limit, min_delay, max_delay, message_template, media_url, media_type")
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (fetchError || !campaign) {
    return Response.json({ error: "Campaign not found" }, { status: 404 });
  }

  if (campaign.status === "running") {
    return Response.json({ error: "Campaign is already running" }, { status: 400 });
  }

  // ── Fetch User Settings ───────────────────────────────────────────────────
  const { data: settings } = await supabase
    .from("user_settings")
    .select("*")
    .eq("owner_id", user.id)
    .maybeSingle();

  const userSettings = settings || {
    max_daily_sends: 500,
    min_send_delay: 30,
    max_send_delay: 60,
    macro_cooldown_enabled: true,
    macro_cooldown_messages: 20,
    macro_cooldown_delay_min: 10,
  };

  // ── Verify user has a connected WhatsApp instance ─────────────────────────
  const { data: instance, error: instanceError } = await supabase
    .from("whatsapp_instances")
    .select("status")
    .eq("user_id", user.id)
    .maybeSingle();

  if (instanceError || !instance || instance.status !== "connected") {
    return Response.json(
      { error: "You must connect a WhatsApp number under 'Connections' and ensure it is fully linked before launching a campaign." },
      { status: 400 }
    );
  }

  // Fetch pending leads
  const { data: leads, error: leadsError } = await supabase
    .from("leads")
    .select("id, business_name, phone_number")
    .eq("campaign_id", id)
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (leadsError) {
    return Response.json({ error: leadsError.message }, { status: 500 });
  }

  if (!leads || leads.length === 0) {
    return Response.json({ error: "No pending leads to send" }, { status: 400 });
  }

  // Fetch step 0 to get the correct template and media
  const { data: steps } = await supabase
    .from("campaign_steps")
    .select("id, step_number, message_template, media_url, media_type, delay_hours")
    .eq("campaign_id", id)
    .order("step_number", { ascending: true });

  const step0 = steps?.find((s) => s.step_number === 0);
  const initialTemplate = step0?.message_template ?? campaign.message_template;
  const initialMediaUrl = step0?.media_url ?? campaign.media_url;
  const initialMediaType = step0?.media_type ?? campaign.media_type;
  const step0Id = step0?.id ?? undefined;

  // Mark campaign as running
  const { error: updateError } = await supabase
    .from("campaigns")
    .update({ status: "running" })
    .eq("id", id);

  if (updateError) {
    return Response.json({ error: updateError.message }, { status: 500 });
  }

  const messageQueue = getMessageQueue();
  let cumulativeDelay = 0;
  let enqueuedCount = 0;
  const min_delay = userSettings.min_send_delay;
  const max_delay = userSettings.max_send_delay;
  const daily_limit = userSettings.max_daily_sends;

  try {
    for (let i = 0; i < leads.length; i++) {
      const lead = leads[i];

      // Random jitter between sends
      const messageDelay = randomBetween(min_delay, max_delay) * 1000;
      cumulativeDelay += messageDelay;

      // Cooldown every batch of messages
      if (userSettings.macro_cooldown_enabled && i > 0 && i % userSettings.macro_cooldown_messages === 0) {
        const cooldownMs = userSettings.macro_cooldown_delay_min * 60 * 1000;
        cumulativeDelay += cooldownMs;
      }

      const jobId = `campaign-${id}-lead-${lead.id}-step-0`;

      // Idempotent: skip if job already queued (prevents double-start)
      const existingJob = await messageQueue.getJob(jobId);
      if (existingJob) {
        console.log(`[start] Job ${jobId} already exists — skipping`);
        continue;
      }

      const jobData: SendMessageJobData = {
        leadId: lead.id,
        campaignId: id,
        ownerId: user.id,
        businessName: lead.business_name,
        phoneNumber: lead.phone_number,
        messageTemplate: initialTemplate,
        mediaUrl: initialMediaUrl ?? null,
        mediaType: initialMediaType ?? null,
        dailyLimit: daily_limit,
        minDelay: min_delay,
        maxDelay: max_delay,
        stepNumber: 0,
        stepId: step0Id,
      };

      await messageQueue.add(`send-${lead.id}`, jobData, {
        delay: cumulativeDelay,
        jobId,
      });

      // Mark lead queued
      await supabase
        .from("leads")
        .update({ status: "queued" })
        .eq("id", lead.id);

      enqueuedCount++;
    }
  } finally {
    await messageQueue.close();
  }

  return Response.json({
    success: true,
    data: {
      campaignId: id,
      enqueuedCount,
      estimatedDurationMs: cumulativeDelay,
    },
  });
}
