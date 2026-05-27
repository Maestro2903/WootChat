import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";

/**
 * GET /api/logs/[id]?page=1
 * Returns paginated message logs for a campaign (id = campaignId).
 */

type Params = { params: Promise<{ id: string }> };

function toCamel(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()),
      v,
    ])
  );
}

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = 50;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const authError = null;

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Verify campaign ownership
  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (!campaign) {
    return Response.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Get leads for this campaign to join with message_logs
  const { data: leads } = await supabase
    .from("leads")
    .select("id, business_name, phone_number")
    .eq("campaign_id", id);

  if (!leads || leads.length === 0) {
    return Response.json({ success: true, data: [], total: 0, page, totalPages: 1 });
  }

  const leadIds = leads.map((l) => l.id);
  const leadMap = Object.fromEntries(leads.map((l) => [l.id, l]));

  const { data: logs, count, error } = await supabase
    .from("message_logs")
    .select("id, lead_id, message, status, sent_at, response, campaign_step_id, evolution_message_id, error_message, metadata", { count: "exact" })
    .in("lead_id", leadIds)
    .order("sent_at", { ascending: false })
    .range(from, to);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  const total = count ?? 0;

  const data = (logs ?? []).map((log) => ({
    ...toCamel(log),
    lead: leadMap[log.lead_id as string]
      ? {
          businessName: leadMap[log.lead_id as string].business_name,
          phoneNumber: leadMap[log.lead_id as string].phone_number,
        }
      : undefined,
  }));

  return Response.json({
    success: true,
    data,
    total,
    page,
    totalPages: Math.ceil(total / limit) || 1,
  });
}
