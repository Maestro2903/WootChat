import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { getBase64FromMedia } from "@/lib/evolution";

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

  let body: { convertToMp4?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    // body is optional
  }

  console.log(`[API] getBase64: msgId=${msgId} convertToMp4=${body.convertToMp4} user=${user.id}`);

  const result = await getBase64FromMedia(
    instanceData.instance_name,
    { id: msgId },
    body.convertToMp4 ?? false
  );

  if (!result.success) {
    const isTooBig = result.error?.includes('too large');
    return Response.json({ error: result.error }, { status: isTooBig ? 413 : 500 });
  }

  return Response.json({ success: true, data: result.data });
}
