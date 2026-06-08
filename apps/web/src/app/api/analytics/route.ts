/**
 * GET /api/analytics
 *
 * Returns aggregate lead stats for the authenticated user, optionally
 * filtered by campaignId. Derives all numbers from the `leads` table —
 * no hardcoded/mock values.
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getClerkSupabaseClient } from "@/utils/supabase/server";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const campaignId = searchParams.get("campaignId"); // optional filter

  try {
    const supabase = await getClerkSupabaseClient();

    // Fetch campaigns for the user
    let campaignQuery = supabase
      .from("campaigns")
      .select("id, name, status")
      .eq("owner_id", userId);

    if (campaignId) {
      campaignQuery = campaignQuery.eq("id", campaignId);
    }

    const { data: campaigns, error: campErr } = await campaignQuery.order(
      "created_at",
      { ascending: false }
    );
    if (campErr) throw campErr;

    // Fetch all leads for this user (or specific campaign)
    let leadsQuery = supabase
      .from("leads")
      .select("id, status, campaign_id")
      .eq("owner_id", userId);

    if (campaignId) {
      leadsQuery = leadsQuery.eq("campaign_id", campaignId);
    }

    const { data: leads, error: leadsErr } = await leadsQuery;
    if (leadsErr) throw leadsErr;

    const allLeads = leads || [];

    // Aggregate totals
    const totals = {
      total: allLeads.length,
      sent: allLeads.filter((l) => l.status === "sent").length,
      replied: allLeads.filter((l) => l.status === "replied").length,
      failed: allLeads.filter((l) => l.status === "failed").length,
      queued: allLeads.filter((l) => l.status === "queued").length,
      pending: allLeads.filter((l) => l.status === "pending").length,
      completed: allLeads.filter((l) => l.status === "completed").length,
    };

    // Per-campaign breakdown
    const campaignStats = (campaigns || []).map((c) => {
      const cLeads = allLeads.filter((l) => l.campaign_id === c.id);
      return {
        id: c.id,
        name: c.name,
        status: c.status,
        total: cLeads.length,
        sent: cLeads.filter((l) => l.status === "sent").length,
        replied: cLeads.filter((l) => l.status === "replied").length,
        failed: cLeads.filter((l) => l.status === "failed").length,
        queued: cLeads.filter((l) => l.status === "queued").length,
        pending: cLeads.filter((l) => l.status === "pending").length,
      };
    });

    return NextResponse.json({
      success: true,
      data: { totals, campaigns: campaignStats },
    });
  } catch (err: any) {
    console.error("[GET /api/analytics]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
