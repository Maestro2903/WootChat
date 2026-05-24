import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { updateMessage } from "@/lib/evolution";
import type { MessageKey } from "@/lib/evolution";

export async function POST(request: Request, { params }: { params: Promise<{ msgId: string }> }) {
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);
  const { data: { user }, error } = await supabase.auth.getUser();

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
  const msgId = decodeURIComponent(resolvedParams.msgId);

  let body: { remoteJid: string; fromMe: boolean; text: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.remoteJid) {
    return Response.json({ error: "remoteJid is required" }, { status: 400 });
  }
  if (!body.text?.trim()) {
    return Response.json({ error: "text is required and cannot be empty" }, { status: 400 });
  }
  if (!body.fromMe) {
    return Response.json({ error: "Can only edit your own messages" }, { status: 403 });
  }

  const messageKey: MessageKey = {
    remoteJid: body.remoteJid,
    fromMe: body.fromMe,
    id: msgId,
  };

  console.log(`[API] updateMessage: msgId=${msgId} remoteJid=${body.remoteJid} user=${user.id}`);

  const result = await updateMessage(
    instanceData.instance_name,
    body.remoteJid,
    messageKey,
    body.text.trim()
  );

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true, messageId: msgId });
}
