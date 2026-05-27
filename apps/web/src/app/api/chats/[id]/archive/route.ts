import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { archiveChat } from "@/lib/evolution";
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

  let body: { archive: boolean; lastMessageKey: MessageKey };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { archive, lastMessageKey } = body;

  if (typeof archive !== "boolean") {
    return Response.json({ error: "archive field must be boolean" }, { status: 400 });
  }
  if (!lastMessageKey?.id || !lastMessageKey?.remoteJid) {
    return Response.json({ error: "lastMessageKey.id and lastMessageKey.remoteJid are required" }, { status: 400 });
  }

  console.log(`[API] archive chat: remoteJid=${remoteJid} archive=${archive} user=${user.id}`);

  const result = await archiveChat(instanceData.instance_name, remoteJid, lastMessageKey, archive);

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true, archived: archive });
}
