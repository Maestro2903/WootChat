import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { markChatAsUnread } from "@/lib/evolution";
import type { MessageKey } from "@/lib/evolution";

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

  let body: { lastMessageKey: MessageKey };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.lastMessageKey?.id) {
    return Response.json({ error: "lastMessageKey.id is required" }, { status: 400 });
  }

  console.log(`[API] mark chat unread: remoteJid=${remoteJid} user=${user.id}`);

  const result = await markChatAsUnread(instanceData.instance_name, remoteJid, body.lastMessageKey);

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true });
}
