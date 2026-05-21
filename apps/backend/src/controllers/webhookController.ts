import { Request, Response } from 'express';
import { prisma } from '../config/database';

/**
 * Handle incoming webhook events from Evolution API.
 * On a messages-upsert event where the message is FROM the contact (not us),
 * mark the corresponding Lead as replied so follow-ups are aborted.
 */
export async function handleEvolutionWebhook(req: Request, res: Response): Promise<void> {
  // Always respond quickly to avoid Evolution API timeouts
  res.status(200).json({ success: true });

  try {
    const body = req.body;

    // Evolution API sends different event types — we only care about inbound messages
    const event = body?.event || body?.type;
    if (event && event !== 'messages.upsert' && event !== 'messages-upsert') {
      return;
    }

    // The payload may be an array or a single message object
    const messages: unknown[] = Array.isArray(body?.data)
      ? body.data
      : body?.data
        ? [body.data]
        : [];

    for (const msg of messages) {
      const message = msg as Record<string, unknown>;

      // Only process messages FROM the contact (not sent by us)
      const key = message?.key as Record<string, unknown> | undefined;
      if (!key || key.fromMe === true) continue;

      const remoteJid = key.remoteJid as string | undefined;
      if (!remoteJid) continue;

      // Skip group messages
      if (remoteJid.endsWith('@g.us')) continue;

      // Extract canonical phone number: strip @s.whatsapp.net, leading +
      const rawPhone = remoteJid.split('@')[0];
      if (!rawPhone) continue;

      // Normalise: strip non-digits, then match against stored phone numbers
      const digitsOnly = rawPhone.replace(/\D/g, '');

      // Find a matching lead that hasn't already replied
      // We try two patterns: exact digits match and with leading + stripped
      const lead = await prisma.lead.findFirst({
        where: {
          status: { notIn: ['replied'] },
          OR: [
            { phoneNumber: rawPhone },
            { phoneNumber: `+${digitsOnly}` },
            { phoneNumber: digitsOnly },
          ],
        },
      });

      if (!lead) continue;

      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          status: 'replied',
          repliedAt: new Date(),
        },
      });

      console.log(`📩 Lead ${lead.id} (${lead.phoneNumber}) marked as replied via webhook.`);
    }
  } catch (err) {
    // Log but don't re-throw — we already sent 200 OK
    console.error('❌ Webhook processing error:', err);
  }
}
