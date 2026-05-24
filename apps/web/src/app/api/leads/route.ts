/**
 * POST /api/leads
 * Manually add a single lead to a campaign.
 */

import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");
  if (!cleaned) return "";
  return cleaned.startsWith("+") ? cleaned : "+" + cleaned;
}

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { campaignId, businessName, phoneNumber } = body as {
    campaignId?: string;
    businessName?: string;
    phoneNumber?: string;
  };

  if (!campaignId) {
    return Response.json({ error: "campaignId is required" }, { status: 400 });
  }
  if (!businessName?.trim()) {
    return Response.json({ error: "businessName is required" }, { status: 400 });
  }
  if (!phoneNumber?.trim()) {
    return Response.json({ error: "phoneNumber is required" }, { status: 400 });
  }

  const normalizedPhone = normalizePhone(phoneNumber.trim());

  if (!PHONE_REGEX.test(normalizedPhone)) {
    return Response.json({
      error: `Invalid phone number format. Please use E.164 format, e.g. +14155552671 (got: ${normalizedPhone})`,
    }, { status: 400 });
  }

  // Verify campaign ownership
  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", campaignId)
    .eq("owner_id", user.id)
    .single();

  if (!campaign) {
    return Response.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Check for duplicate phone in this campaign
  const { data: existing } = await supabase
    .from("leads")
    .select("id")
    .eq("campaign_id", campaignId)
    .eq("phone_number", normalizedPhone)
    .single();

  if (existing) {
    return Response.json({
      error: `A lead with phone ${normalizedPhone} already exists in this campaign`,
    }, { status: 409 });
  }

  const { data, error } = await supabase
    .from("leads")
    .insert({
      campaign_id: campaignId,
      owner_id: user.id,
      business_name: businessName.trim(),
      phone_number: normalizedPhone,
      status: "pending",
    })
    .select()
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  // Convert snake_case to camelCase for the client
  const lead = {
    id: data.id,
    campaignId: data.campaign_id,
    businessName: data.business_name,
    phoneNumber: data.phone_number,
    status: data.status,
    lastSentAt: data.last_sent_at ?? null,
    lastMessageAt: data.last_message_at ?? null,
    errorMessage: data.error_message ?? null,
    currentStepNumber: data.current_step_number ?? 0,
    repliedAt: data.replied_at ?? null,
    nextScheduledAt: data.next_scheduled_at ?? null,
    completedAt: data.completed_at ?? null,
    stoppedReason: data.stopped_reason ?? null,
    createdAt: data.created_at,
  };

  return Response.json({ success: true, data: lead }, { status: 201 });
}
