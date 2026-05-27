import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { deleteMessageForEveryone } from "@/lib/evolution";

export async function DELETE(request: Request, { params }: { params: Promise<{ msgId: string }> }) {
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
  const messageId = decodeURIComponent(resolvedParams.msgId);

  let body: { remoteJid: string; fromMe: boolean; participant?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.remoteJid) {
    return Response.json({ error: "remoteJid is required" }, { status: 400 });
  }
  if (typeof body.fromMe !== "boolean") {
    return Response.json({ error: "fromMe must be boolean" }, { status: 400 });
  }

  // Security: only allow deleting own messages
  if (!body.fromMe) {
    return Response.json({ error: "Can only delete your own messages" }, { status: 403 });
  }

  console.log(`[API] deleteMessageForEveryone: msgId=${messageId} remoteJid=${body.remoteJid} user=${user.id}`);

  const result = await deleteMessageForEveryone(
    instanceData.instance_name,
    messageId,
    body.remoteJid,
    body.fromMe,
    body.participant
  );

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true, deleted: messageId });
}
