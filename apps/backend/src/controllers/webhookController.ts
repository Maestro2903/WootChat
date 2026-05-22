import { Request, Response } from 'express';
import { getSupabaseAdmin } from '../config/supabase';

/**
 * Handle incoming webhook events from Evolution API.
 *
 * SAFETY RULES:
 *  - Always respond 200 immediately to prevent Evolution API timeouts
 *  - All processing is async/fire-and-forget after the 200 response
 *  - All errors are caught and logged — never rethrown
 *  - Supabase persistence is additive (fails silently if not configured)
 *  - Existing lead-reply logic is UNCHANGED
 */
export async function handleEvolutionWebhook(
  req: Request,
  res: Response
): Promise<void> {
  // ── Respond immediately — Evolution API has a tight timeout ──────────────
  res.status(200).json({ success: true });

  // ── Optional: log raw payload for observability ───────────────────────────
  const instanceName =
    req.body?.instance || req.body?.sender || 'unknown';
  const event = req.body?.event || req.body?.type || 'unknown';
  console.log(`[Webhook] Received event="${event}" instance="${instanceName}"`);

  try {
    const body = req.body;

    // Evolution API sends different event types — we only care about inbound messages
    if (event && event !== 'messages.upsert' && event !== 'messages-upsert') {
      return;
    }

    const messages: unknown[] = Array.isArray(body?.data)
      ? body.data
      : body?.data
        ? [body.data]
        : [];

    const supabase = getSupabaseAdmin()!;

    for (const msg of messages) {
      const message = msg as Record<string, unknown>;

      const key = message?.key as Record<string, unknown> | undefined;
      if (!key || key.fromMe === true) continue;

      const remoteJid = key.remoteJid as string | undefined;
      if (!remoteJid) continue;

      if (remoteJid.endsWith('@g.us')) continue;

      const rawPhone = remoteJid.split('@')[0];
      if (!rawPhone) continue;

      const digitsOnly = rawPhone.replace(/\D/g, '');

      // Find a matching lead that hasn't already replied
      const { data: lead, error: leadError } = await supabase
        .from('leads')
        .select('*')
        .neq('status', 'replied')
        .or(`phone_number.eq.${rawPhone},phone_number.eq.+${digitsOnly},phone_number.eq.${digitsOnly}`)
        .limit(1)
        .single();

      if (leadError || !lead) continue;

      await supabase
        .from('leads')
        .update({
          status: 'replied',
          replied_at: new Date().toISOString(),
        })
        .eq('id', lead.id);

      console.log(
        `📩 Lead ${lead.id} (${lead.phone_number}) marked as replied via webhook.`
      );

      const textContent =
        (message.message as any)?.conversation ||
        (message.message as any)?.extendedTextMessage?.text ||
        '[Media/Unsupported]';

      const messageId = String(key.id);

      // Upsert to prevent duplicate logs on webhook retries
      const { data: existingLog } = await supabase
        .from('message_logs')
        .select('id')
        .eq('lead_id', lead.id)
        .eq('response', messageId)
        .single();

      if (!existingLog) {
        await supabase
          .from('message_logs')
          .insert({
            lead_id: lead.id,
            message: textContent,
            status: 'received',
            response: messageId,
          });
      }

      persistWebhookEvent(event, body, lead.id).catch((err) => {
        console.warn('[Webhook] Supabase persistence failed (non-fatal):', err);
      });
    }
  } catch (err) {
    console.error('❌ Webhook processing error:', err);
  }
}

/**
 * Async fire-and-forget: persist raw webhook event to Supabase.
 * Safe to fail — existing behavior is unaffected.
 */
async function persistWebhookEvent(
  event: string,
  payload: unknown,
  leadId: string | null
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;

  await supabase.from('webhook_events').insert({
    event_type: event,
    lead_id: leadId,
    payload,
    received_at: new Date().toISOString(),
  });
}
