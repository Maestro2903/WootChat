import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { findMessagesRaw } from "@/lib/evolution";

export async function POST(request: Request) {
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

  let body: { remoteJid?: string; query?: string; page?: number; offset?: number } = {};
  try {
    body = await request.json();
  } catch {
    // body is optional
  }

  // Build where clause — search within a specific chat or globally
  const where: Record<string, unknown> = {};
  if (body.remoteJid) {
    where.key = { remoteJid: body.remoteJid };
  }

  console.log(`[API] searchMessages: remoteJid=${body.remoteJid ?? 'all'} query=${body.query ?? ''} page=${body.page ?? 1} user=${user.id}`);

  const result = await findMessagesRaw(
    instanceData.instance_name,
    where,
    body.page ?? 1,
    body.offset ?? 20
  );

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  let data = result.data ?? [];

  // Client-side text filter when query is provided
  if (body.query) {
    const q = body.query.toLowerCase();
    data = data.filter((msg) => {
      const m = msg.message;
      if (!m) return false;
      const text = (
        m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        m.documentMessage?.title ||
        ''
      ).toLowerCase();
      return text.includes(q);
    });
  }

  return Response.json({ success: true, data, total: data.length });
}
