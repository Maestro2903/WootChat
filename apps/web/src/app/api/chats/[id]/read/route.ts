import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { markMessageAsRead } from "@/lib/evolution";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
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
  const remoteJid = decodeURIComponent(resolvedParams.id);
  const body = await request.json();
  const { messageId, fromMe } = body;

  if (!messageId || typeof fromMe !== 'boolean') {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  const result = await markMessageAsRead(instanceData.instance_name, remoteJid, messageId, fromMe);

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true });
}
