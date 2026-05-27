import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";
import { sendChatReply } from "@/lib/evolution";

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
  const body = await request.json();
  const { text } = body;

  if (!text) {
    return Response.json({ error: "Invalid request body: missing text" }, { status: 400 });
  }

  const result = await sendChatReply(instanceData.instance_name, remoteJid, text);

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true, data: result.response });
}
