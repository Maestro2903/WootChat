import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";

type Params = { params: Promise<{ id: string }> };

// ── helpers ───────────────────────────────────────────────────────────────────

function toCamel(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()),
      v,
    ])
  );
}

// ── GET /api/campaigns/[id] ───────────────────────────────────────────────────

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const authError = null;

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Fetch campaign
  const { data: campaign, error: campaignError } = await supabase
    .from("campaigns")
    .select("*")
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (campaignError || !campaign) {
    return Response.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Fetch associated leads with stats
  const { data: leads } = await supabase
    .from("leads")
    .select("*")
    .eq("campaign_id", id)
    .order("created_at", { ascending: false });

  // Fetch campaign steps
  const { data: steps } = await supabase
    .from("campaign_steps")
    .select("*")
    .eq("campaign_id", id)
    .order("step_number", { ascending: true });

  const leadsData = (leads ?? []).map(toCamel);
  const stepsData = (steps ?? []).map(toCamel);

  // Compute lead stats
  const leadStats = {
    total: leadsData.length,
    pending: leadsData.filter((l) => l.status === "pending").length,
    queued: leadsData.filter((l) => l.status === "queued").length,
    sent: leadsData.filter((l) => l.status === "sent").length,
    failed: leadsData.filter((l) => l.status === "failed").length,
    replied: leadsData.filter((l) => l.status === "replied").length,
  };

  const result = {
    ...toCamel(campaign),
    leads: leadsData,
    steps: stepsData,
    leadStats,
  };

  return Response.json({ success: true, data: result });
}

// ── PATCH /api/campaigns/[id] ─────────────────────────────────────────────────

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const authError = null;

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Convert camelCase body keys to snake_case for DB
  const toSnake = (str: string) => str.replace(/([A-Z])/g, (c) => `_${c.toLowerCase()}`);
  const updateData = Object.fromEntries(
    Object.entries(body).map(([k, v]) => [toSnake(k), v])
  );

  const { data, error } = await supabase
    .from("campaigns")
    .update(updateData)
    .eq("id", id)
    .eq("owner_id", user.id)
    .select()
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true, data: toCamel(data) });
}

// ── DELETE /api/campaigns/[id] ────────────────────────────────────────────────

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const user = { id: userId };
  const supabase = await getClerkSupabaseClient();
  const authError = null;

  if (authError || !user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { error } = await supabase
    .from("campaigns")
    .delete()
    .eq("id", id)
    .eq("owner_id", user.id);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true });
}
