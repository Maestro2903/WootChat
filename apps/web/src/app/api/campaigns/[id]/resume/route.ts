import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const authError = null;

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

  if (campaign.status !== "paused") {
    return Response.json({ error: "Campaign is not paused" }, { status: 400 });
  }

  // Only update DB status. Delayed BullMQ jobs will naturally proceed —
  // the processor checks campaign.status and will no longer re-delay them.
  // We do NOT globally resume the BullMQ queue — that could interfere with
  // other queue management operations.
  const { error } = await supabase
    .from("campaigns")
    .update({ status: "running" })
    .eq("id", id);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true, data: { campaignId: id, status: "running" } });
}
