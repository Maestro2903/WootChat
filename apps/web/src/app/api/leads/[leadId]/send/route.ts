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

type Params = { params: Promise<{ leadId: string }> };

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

export async function POST(request: Request, { params }: Params) {
  const { leadId } = await params;
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const authError = null;

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let force = false;
  try {
    const body = await request.json();
    force = !!body.force;
  } catch {
    // body is optional
  }

  // Fetch lead with campaign details
  const { data: lead } = await supabase
    .from("leads")
    .select("*, campaign:campaigns(id, message_template, media_url, media_type, daily_limit, min_delay, max_delay, status)")
    .eq("id", leadId)
    .eq("owner_id", user.id)
    .single();

  if (!lead) {
    return Response.json({ error: "Lead not found" }, { status: 404 });
  }

  if (lead.status === "sent" && !force) {
    return Response.json({ error: "Lead has already been sent" }, { status: 400 });
  }

  if (lead.status === "queued" || lead.status === "sending") {
    return Response.json({ error: "Lead is currently being processed" }, { status: 400 });
  }

  const campaign = lead.campaign as any;
  if (!campaign) {
    return Response.json({ error: "Campaign not found for this lead" }, { status: 404 });
  }

  // Fetch step 0 for the correct template
  const { data: steps } = await supabase
    .from("campaign_steps")
    .select("id, step_number, message_template, media_url, media_type")
    .eq("campaign_id", campaign.id)
    .order("step_number", { ascending: true });

  const currentStep = steps?.find((s) => s.step_number === (lead.current_step_number ?? 0)) ?? steps?.[0];
  const template = currentStep?.message_template ?? campaign.message_template;
  const mediaUrl = currentStep?.media_url ?? campaign.media_url;
  const mediaType = currentStep?.media_type ?? campaign.media_type;
  const stepId = currentStep?.id;
  const stepNumber = currentStep?.step_number ?? 0;

  // Mark lead as queued
  const { error: updateError } = await supabase
    .from("leads")
    .update({ status: "queued", error_message: null })
    .eq("id", leadId);

  if (updateError) {
    return Response.json({ error: updateError.message }, { status: 500 });
  }

  const jobData: SendMessageJobData = {
    leadId: lead.id,
    campaignId: campaign.id,
    ownerId: user.id,
    businessName: lead.business_name,
    phoneNumber: lead.phone_number,
    messageTemplate: template,
    mediaUrl: mediaUrl ?? null,
    mediaType: mediaType ?? null,
    dailyLimit: campaign.daily_limit,
    minDelay: campaign.min_delay,
    maxDelay: campaign.max_delay,
    stepNumber,
    stepId,
    isSingleSend: true,
  };

  // Small random jitter (5-15 seconds) for individual sends
  const delay = (Math.floor(Math.random() * 10) + 5) * 1000;
  const jobId = force
    ? `single-lead-${leadId}-step-${stepNumber}-${Date.now()}`
    : `campaign-${campaign.id}-lead-${leadId}-step-${stepNumber}`;

  const messageQueue = getMessageQueue();
  try {
    await messageQueue.add(`send-${leadId}-single`, jobData, { delay, jobId });
  } finally {
    await messageQueue.close();
  }

  return Response.json({ success: true, data: { leadId: lead.id, status: "queued" } });
}
