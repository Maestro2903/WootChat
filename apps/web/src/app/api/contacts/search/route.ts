import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { findContactsRaw } from "@/lib/evolution";

export async function POST(request: Request) {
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

  let body: { query?: string } = {};
  try {
    body = await request.json();
  } catch {
    // body is optional
  }

  const where = body.query ? { id: body.query } : undefined;

  console.log(`[API] findContacts: query=${body.query ?? 'all'} user=${user.id}`);

  const result = await findContactsRaw(instanceData.instance_name, where);

  if (!result.success) {
    return Response.json({ error: result.error }, { status: 500 });
  }

  // Client-side filter for partial name/number matching when query is provided
  let data = result.data ?? [];
  if (body.query) {
    const q = body.query.toLowerCase();
    data = data.filter((c) => {
      const name = (c.name ?? c.pushName ?? c.verifiedName ?? '').toLowerCase();
      const jid = (c.remoteJid ?? '').toLowerCase();
      return name.includes(q) || jid.includes(q);
    });
  }

  return Response.json({ success: true, data });
}
