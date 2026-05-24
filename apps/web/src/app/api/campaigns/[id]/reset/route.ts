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
    .select("id")
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (fetchError || !campaign) {
    return Response.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Reset all leads back to pending, clearing all automation tracking fields
  const { error: leadsError } = await supabase
    .from("leads")
    .update({
      status: "pending",
      last_sent_at: null,
      last_message_at: null,
      error_message: null,
      current_step_number: 0,
      next_scheduled_at: null,
      completed_at: null,
      stopped_reason: null,
      replied_at: null,
    })
    .eq("campaign_id", id);

  if (leadsError) {
    return Response.json({ error: leadsError.message }, { status: 500 });
  }

  // Delete all message logs for leads in this campaign
  const { data: leads } = await supabase
    .from("leads")
    .select("id")
    .eq("campaign_id", id);

  if (leads && leads.length > 0) {
    await supabase
      .from("message_logs")
      .delete()
      .in("lead_id", leads.map((l) => l.id));
  }

  // Set campaign back to draft
  const { error: campaignError } = await supabase
    .from("campaigns")
    .update({ status: "draft" })
    .eq("id", id);

  if (campaignError) {
    return Response.json({ error: campaignError.message }, { status: 500 });
  }

  return Response.json({ success: true, data: { campaignId: id, status: "draft", reset: true } });
}
