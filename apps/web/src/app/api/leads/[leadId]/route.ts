import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

type Params = { params: Promise<{ leadId: string }> };

// ── DELETE /api/leads/[leadId] ────────────────────────────────────────────────

export async function DELETE(_req: Request, { params }: Params) {
  const { leadId } = await params;
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Verify ownership via owner_id
  const { data: lead } = await supabase
    .from("leads")
    .select("id")
    .eq("id", leadId)
    .eq("owner_id", user.id)
    .single();

  if (!lead) {
    return Response.json({ error: "Lead not found" }, { status: 404 });
  }

  const { error } = await supabase.from("leads").delete().eq("id", leadId);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true, data: { deleted: true, leadId } });
}
