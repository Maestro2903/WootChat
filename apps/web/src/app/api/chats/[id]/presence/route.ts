import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { sendPresence } from "@/lib/evolution";
import type { PresenceType } from "@/lib/evolution";

const VALID_PRESENCES: PresenceType[] = ['composing', 'recording', 'paused', 'available'];

// Simple in-memory throttle per user+chat (prevents presence spam)
const lastPresenceSent = new Map<string, number>();
const PRESENCE_THROTTLE_MS = 3000;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const error = null;

  if (error || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: instanceData } = await supabase
    .from("whatsapp_instances")
    .select("instance_name")
    .eq("user_id", user.id)
    .single();

  if (!instanceData) {
    return Response.json({ error: "No WhatsApp instance connected" }, { status: 400 });
  }

  const resolvedParams = await params;
  const remoteJid = decodeURIComponent(resolvedParams.id);

  let body: { presence: PresenceType; delay?: number };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!VALID_PRESENCES.includes(body.presence)) {
    return Response.json({
      error: `Invalid presence. Must be one of: ${VALID_PRESENCES.join(', ')}`,
    }, { status: 400 });
  }

  // Throttle: max 1 presence event per 3 seconds per user+chat
  const throttleKey = `${user.id}:${remoteJid}`;
  const now = Date.now();
  const last = lastPresenceSent.get(throttleKey) ?? 0;
  if (now - last < PRESENCE_THROTTLE_MS) {
    return Response.json({ success: true, throttled: true });
  }
  lastPresenceSent.set(throttleKey, now);

  // Extract phone number from JID
  const number = remoteJid.endsWith('@g.us')
    ? remoteJid
    : remoteJid.replace(/@s\.whatsapp\.net$/, '').replace(/@lid$/, '');

  console.log(`[API] sendPresence: number=${number} presence=${body.presence} user=${user.id}`);

  const result = await sendPresence(
    instanceData.instance_name,
    number,
    body.presence,
    body.delay ?? 1200
  );

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true });
}
