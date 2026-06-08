/**
 * GET /api/campaigns/reporting
 *
 * Returns per-campaign summary statistics for reporting purposes.
 * Derives from leads table — no hardcoded values.
 */

import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getClerkSupabaseClient } from "@/utils/supabase/server";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = await getClerkSupabaseClient();

    // Fetch campaigns
    const { data: campaigns, error: campErr } = await supabase
      .from("campaigns")
      .select("id, name, status, created_at, daily_limit")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false });

    if (campErr) throw campErr;

    // Fetch all leads for this user
    const { data: leads, error: leadsErr } = await supabase
      .from("leads")
      .select("id, status, campaign_id")
      .eq("owner_id", userId);

    if (leadsErr) throw leadsErr;

    const allLeads = leads || [];

    const rows = (campaigns || []).map((c) => {
      const cLeads = allLeads.filter((l) => l.campaign_id === c.id);
      const sent = cLeads.filter((l) => l.status === "sent").length;
      const replied = cLeads.filter((l) => l.status === "replied").length;
      const failed = cLeads.filter((l) => l.status === "failed").length;
      const total = cLeads.length;
      const replyRate = sent > 0 ? Math.round((replied / sent) * 100) : 0;

      return {
        id: c.id,
        name: c.name,
        status: c.status,
        createdAt: c.created_at,
        dailyLimit: c.daily_limit,
        total,
        sent,
        replied,
        failed,
        replyRate,
      };
    });

    return NextResponse.json({ success: true, data: rows });
  } catch (err: any) {
    console.error("[GET /api/campaigns/reporting]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
