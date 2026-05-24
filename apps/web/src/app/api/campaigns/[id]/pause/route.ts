import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const cookieStore = await cookies();
  const supabase = await createClient(cookieStore);
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: campaign, error: fetchError } = await supabase
    .from("campaigns")
    .select("status")
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (fetchError || !campaign) {
    return Response.json({ error: "Campaign not found" }, { status: 404 });
  }

  if (campaign.status !== "running") {
    return Response.json({ error: "Campaign is not running" }, { status: 400 });
  }

  // Only update DB status. The BullMQ worker checks campaign status before
  // each send and will re-delay any jobs that run while status is 'paused'.
  // We do NOT globally pause the BullMQ queue — that would freeze ALL campaigns.
  const { error } = await supabase
    .from("campaigns")
    .update({ status: "paused" })
    .eq("id", id);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true, data: { campaignId: id, status: "paused" } });
}
