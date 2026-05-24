/**
 * POST /api/webhooks/evolution
 *
 * Receives inbound events from Evolution API via webhook.
 * Handles MESSAGES_UPSERT events to detect when a lead replies,
 * then marks the lead as 'replied' and suppresses future follow-ups.
 *
 * Configure this URL in Evolution API:
 *   POST /webhook/set/{instance}
 *   { "url": "https://yourapp.com/api/webhooks/evolution", "events": ["MESSAGES_UPSERT"] }
 */

import { createClient } from "@supabase/supabase-js";

// Inline utility to avoid workspace package resolution issues in Next.js API routes
function normalizeIncomingPhone(raw: string): string {
  const stripped = raw.replace(/@.*$/, "").trim();
  if (stripped.startsWith("+")) return stripped;
  return `+${stripped}`;
}

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(request: Request) {
  try {
    // Optional webhook secret verification
    const webhookSecret = process.env.EVOLUTION_WEBHOOK_SECRET;
    if (webhookSecret) {
      const receivedSecret = request.headers.get("x-evolution-webhook-token") ||
                             request.headers.get("authorization")?.replace("Bearer ", "");
      if (receivedSecret !== webhookSecret) {
        console.warn("[Webhook] Invalid webhook secret received");
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON" }, { status: 400 });
    }

    // Evolution API webhook event structure:
    // { event: "MESSAGES_UPSERT", data: { key: { remoteJid, fromMe, id }, ... } }
    const event = body?.event;
    const data = body?.data;

    // Only process incoming messages (not our outbound ones)
    if (event !== "MESSAGES_UPSERT" && event !== "messages.upsert") {
      // Not a message event — acknowledge and ignore
      return Response.json({ received: true, processed: false, reason: `Ignored event: ${event}` });
    }

    const messageKey = data?.key;
    const fromMe = messageKey?.fromMe ?? data?.message?.key?.fromMe;

    if (fromMe === true) {
      // This is a message we sent — not a reply
      return Response.json({ received: true, processed: false, reason: "fromMe=true" });
    }

    // Extract sender JID
    const remoteJid: string = messageKey?.remoteJid || data?.remoteJid || "";

    if (!remoteJid) {
      return Response.json({ received: true, processed: false, reason: "No remoteJid" });
    }

    // Skip group messages
    if (remoteJid.includes("@g.us")) {
      return Response.json({ received: true, processed: false, reason: "Group message ignored" });
    }

    // Normalize JID to E.164 phone number
    const normalizedPhone = normalizeIncomingPhone(remoteJid);

    console.log(`[Webhook] Inbound reply from ${remoteJid} → normalized: ${normalizedPhone}`);

    const supabase = getSupabaseAdmin();

    // Find matching leads in active campaigns (running or paused)
    // Join through campaigns table to check status
    const { data: matchingLeads, error: queryError } = await supabase
      .from("leads")
      .select("id, campaign_id, status, owner_id, campaign:campaigns!inner(status)")
      .eq("phone_number", normalizedPhone)
      .in("status", ["queued", "sent", "pending"])
      .filter("campaign.status", "in", '("running","paused")');

    if (queryError) {
      console.error("[Webhook] Error querying leads:", queryError.message);
      return Response.json({ error: "DB error" }, { status: 500 });
    }

    if (!matchingLeads || matchingLeads.length === 0) {
      console.log(`[Webhook] No active leads found for ${normalizedPhone}`);
      return Response.json({ received: true, processed: false, reason: "No matching active leads" });
    }

    const now = new Date().toISOString();
    const updatedLeadIds: string[] = [];

    for (const lead of matchingLeads) {
      if (lead.status === "replied") continue;

      const { error: updateError } = await supabase
        .from("leads")
        .update({
          status: "replied",
          replied_at: now,
          stopped_reason: "inbound_reply",
          next_scheduled_at: null, // Cancel any scheduled follow-up display
        })
        .eq("id", lead.id);

      if (updateError) {
        console.error(`[Webhook] Failed to update lead ${lead.id}:`, updateError.message);
      } else {
        updatedLeadIds.push(lead.id);
        console.log(`[Webhook] Marked lead ${lead.id} (campaign ${lead.campaign_id}) as replied`);

        // Note: We do NOT cancel the BullMQ job here because:
        // 1. Job IDs may not be predictable from here (we'd need Redis access)
        // 2. The processor itself checks lead.status === 'replied' before sending
        // 3. This is the safer, simpler approach
      }
    }

    return Response.json({
      received: true,
      processed: true,
      markedReplied: updatedLeadIds.length,
      leadIds: updatedLeadIds,
    });
  } catch (err: any) {
    console.error("[Webhook] Unhandled error:", err.message);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}
