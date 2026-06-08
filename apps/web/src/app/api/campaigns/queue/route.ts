/**
 * GET /api/campaigns/queue
 *
 * Returns leads with status='queued', joined with campaign name.
 * No mock data — fresh install returns an empty array.
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getClerkSupabaseClient } from "@/utils/supabase/server";
import { toCamelCase } from "@/lib/dbMapping";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const campaignId = searchParams.get("campaignId");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(100, parseInt(searchParams.get("limit") || "50", 10));
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  try {
    const supabase = await getClerkSupabaseClient();

    let query = supabase
      .from("leads")
      .select(
        "id, business_name, phone_number, status, next_scheduled_at, current_step_number, campaign_id, campaign:campaigns(name)",
        { count: "exact" }
      )
      .eq("owner_id", userId)
      .eq("status", "queued");

    if (campaignId) {
      query = query.eq("campaign_id", campaignId);
    }

    const { data, count, error } = await query
      .order("next_scheduled_at", { ascending: true })
      .range(from, to);

    if (error) throw error;

    return NextResponse.json({
      success: true,
      data: toCamelCase(data || []),
      total: count || 0,
      page,
      totalPages: count ? Math.ceil(count / limit) : 1,
    });
  } catch (err: any) {
    console.error("[GET /api/campaigns/queue]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
