import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { createLead, getLeadsByCampaign, getAllLeads } from "@outreach/core/src/leadService";
import { toSnakeCase } from "@/lib/dbMapping";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const campaignId = searchParams.get("campaignId") || "";
  const search = searchParams.get("search") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(200, parseInt(searchParams.get("limit") || "50", 10));

  try {
    let res;
    if (campaignId) {
      res = await getLeadsByCampaign(userId, campaignId, page, limit);
    } else {
      res = await getAllLeads(userId, page, limit, search);
    }
    return NextResponse.json({ success: true, ...toSnakeCase(res) });
  } catch (err: any) {
    console.error("[GET /api/leads]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { campaignId, businessName, phoneNumber } = body;

  if (!campaignId) {
    return NextResponse.json({ error: "campaignId is required" }, { status: 400 });
  }
  if (!phoneNumber?.trim()) {
    return NextResponse.json({ error: "phoneNumber is required" }, { status: 400 });
  }

  try {
    const data = await createLead(userId, campaignId, businessName, phoneNumber);
    return NextResponse.json({ success: true, data: toSnakeCase(data) }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/leads]", err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
