
/**
 * POST /api/webhooks/evolution
 *
 * Receives inbound events from Evolution API via webhook.
 * Handles MESSAGES_UPSERT events to detect when a lead replies,
 * then marks the lead as 'replied' and suppresses future follow-ups.
 *
 * Tenant isolation: the webhook payload includes the Evolution API instance name.
 * We resolve the owning tenant via whatsapp_instances and scope ALL queries to
 * that tenant's owner_id — preventing cross-tenant data contamination when
 * multiple tenants target the same phone number in concurrent campaigns.
 *
 * Security: Set EVOLUTION_WEBHOOK_SECRET in your environment.
 * The webhook handler uses a constant-time comparison to prevent timing attacks.
 * Without a secret, the endpoint is open to spoofed events — set one in production.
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

/**
 * Constant-time string comparison via Web Crypto API.
 * Prevents timing-oracle attacks where an attacker could guess the secret
 * character-by-character by measuring response time differences.
 */
async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);

  // Must be same length to use subtle.timingSafeEqual — pad to equal length
  // but still fail if lengths differ (prevents length-leaking short-circuit).
  const maxLen = Math.max(aBytes.length, bBytes.length);
  const aPadded = new Uint8Array(maxLen);
  const bPadded = new Uint8Array(maxLen);
  aPadded.set(aBytes);
  bPadded.set(bBytes);

  // Import both as raw HMAC keys then compare via crypto.subtle (constant time)
  const [keyA, keyB] = await Promise.all([
    crypto.subtle.importKey("raw", aPadded, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
    crypto.subtle.importKey("raw", bPadded, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
  ]);

  const probe = enc.encode("__timing_probe__");
  const [sigA, sigB] = await Promise.all([
    crypto.subtle.sign("HMAC", keyA, probe),
    crypto.subtle.sign("HMAC", keyB, probe),
  ]);

  // timingSafeEqual check on the HMAC outputs (same length — 32 bytes each)
  const viewA = new Uint8Array(sigA);
  const viewB = new Uint8Array(sigB);
  let diff = 0;
  for (let i = 0; i < viewA.length; i++) {
    diff |= viewA[i] ^ viewB[i];
  }
  // Also factor in length mismatch
  diff |= aBytes.length ^ bBytes.length;
  return diff === 0;
}

export async function POST(request: Request) {
  try {
    // ── Webhook secret verification ─────────────────────────────────────────
    // EVOLUTION_WEBHOOK_SECRET must be set in production to prevent spoofed events.
    // Without it, anyone can POST fake reply events and stop your campaigns.
    const webhookSecret = process.env.EVOLUTION_WEBHOOK_SECRET;

    if (!webhookSecret) {
      // Warn loudly in server logs — do not silently allow open webhooks in prod.
      console.warn(
        "[Webhook] ⚠️  EVOLUTION_WEBHOOK_SECRET is not set. " +
        "This endpoint is unauthenticated — set a secret in production."
      );
    } else {
      const receivedSecret =
        request.headers.get("x-evolution-webhook-token") ??
        request.headers.get("authorization")?.replace("Bearer ", "") ??
        "";

      const valid = await timingSafeEqual(receivedSecret, webhookSecret);
      if (!valid) {
        console.warn("[Webhook] ❌ Invalid webhook secret — request rejected");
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
    // { event: "MESSAGES_UPSERT", instance: "<instanceName>", data: { key: { remoteJid, fromMe, id }, ... } }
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

    // ── Tenant isolation: resolve which account owns this Evolution instance ──
    // Evolution API sends the instance name in the top-level "instance" field.
    // Without this check, a reply to a shared phone number would mark leads across
    // ALL tenants as replied — a critical cross-tenant data contamination bug.
    const instanceName: string =
      body?.instance ||
      body?.data?.instance ||
      body?.instanceName ||
      "";

    if (!instanceName) {
      console.warn("[Webhook] Missing instanceName in payload — cannot scope to tenant");
      return Response.json({ received: true, processed: false, reason: "No instanceName in payload" });
    }

    const supabase = getSupabaseAdmin();

    // Look up which tenant owns this WhatsApp instance
    const { data: instanceRecord, error: instanceLookupError } = await supabase
      .from("whatsapp_instances")
      .select("user_id")
      .eq("instance_name", instanceName)
      .maybeSingle();

    if (instanceLookupError) {
      console.error("[Webhook] Instance lookup error:", instanceLookupError.message);
      return Response.json({ error: "DB error" }, { status: 500 });
    }

    if (!instanceRecord) {
      console.warn(`[Webhook] Unknown instance "${instanceName}" — no matching tenant`);
      return Response.json({ received: true, processed: false, reason: "Unknown instance" });
    }

    const tenantOwnerId = instanceRecord.user_id;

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

    console.log(`[Webhook] Inbound reply from ${remoteJid} → normalized: ${normalizedPhone} (instance: ${instanceName}, tenant: ${tenantOwnerId})`);

    // Find matching leads in active campaigns for THIS TENANT ONLY.
    // The eq("owner_id", tenantOwnerId) guard is the critical tenant isolation boundary:
    // it ensures a reply to a shared phone number cannot affect another tenant's leads.
    const { data: matchingLeads, error: queryError } = await supabase
      .from("leads")
      .select("id, campaign_id, status, owner_id, campaign:campaigns!inner(status)")
      .eq("phone_number", normalizedPhone)
      .eq("owner_id", tenantOwnerId)
      .in("status", ["queued", "sent", "pending"])
      .filter("campaign.status", "in", '("running","paused")');

    if (queryError) {
      console.error("[Webhook] Error querying leads:", queryError.message);
      return Response.json({ error: "DB error" }, { status: 500 });
    }

    if (!matchingLeads || matchingLeads.length === 0) {
      console.log(`[Webhook] No active leads found for ${normalizedPhone} under tenant ${tenantOwnerId}`);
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

        // Insert into webhook_events so Supabase Realtime fires the chat UI subscription.
        // The chats page registers: supabase.channel('public:webhook_events').on('postgres_changes',
        // { event: 'INSERT', table: 'webhook_events' }, ...).subscribe()
        // Without this insert, that subscription is completely dead and the UI relies solely
        // on inefficient HTTP polling to detect new inbound messages.
        const { error: webhookEventError } = await supabase.from("webhook_events").insert({
          lead_id: lead.id,
          event_type: "MESSAGES_UPSERT",
          raw_payload: body,
          received_at: now,
        });

        if (webhookEventError) {
          // Non-fatal — realtime is a nice-to-have; the lead status is already updated
          console.warn(`[Webhook] Failed to insert webhook_event for lead ${lead.id}:`, webhookEventError.message);
        }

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
