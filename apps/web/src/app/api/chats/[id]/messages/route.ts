import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { fetchMessages } from "@/lib/evolution";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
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
  const { searchParams } = new URL(request.url);
  const limit = parseInt(searchParams.get('limit') || '50', 10);

  const result = await fetchMessages(instanceData.instance_name, remoteJid, limit);

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  return Response.json({ success: true, data: result.data });
}
