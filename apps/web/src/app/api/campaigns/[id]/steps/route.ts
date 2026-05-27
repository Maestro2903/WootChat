import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { auth } from "@clerk/nextjs/server";

type Params = { params: Promise<{ id: string }> };

function toCamel(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()),
      v,
    ])
  );
}

// ── GET /api/campaigns/[id]/steps ─────────────────────────────────────────────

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

  const { data: steps, error } = await supabase
    .from("campaign_steps")
    .select("*")
    .eq("campaign_id", id)
    .order("step_number", { ascending: true });

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ success: true, data: (steps ?? []).map(toCamel) });
}

// ── PUT /api/campaigns/[id]/steps ─────────────────────────────────────────────

export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;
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

  let body: { steps: Array<{
    stepNumber: number;
    messageTemplate: string;
    mediaUrl?: string | null;
    mediaType?: string | null;
    delayHours?: number;
  }> };

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(body.steps)) {
    return Response.json({ error: "steps must be an array" }, { status: 400 });
  }

  // Delete existing steps and re-insert (upsert by campaign_id + step_number)
  const { error: deleteError } = await supabase
    .from("campaign_steps")
    .delete()
    .eq("campaign_id", id);

  if (deleteError) {
    return Response.json({ error: deleteError.message }, { status: 500 });
  }

  const rows = body.steps.map((step) => ({
    campaign_id: id,
    owner_id: user.id,
    step_number: step.stepNumber,
    message_template: step.messageTemplate,
    media_url: step.mediaUrl ?? null,
    media_type: step.mediaType ?? null,
    delay_hours: step.delayHours ?? (step.stepNumber === 0 ? 0 : 24),
  }));

  const { data: inserted, error: insertError } = await supabase
    .from("campaign_steps")
    .insert(rows)
    .select();

  if (insertError) {
    return Response.json({ error: insertError.message }, { status: 500 });
  }

  return Response.json({ success: true, data: (inserted ?? []).map(toCamel) });
}
