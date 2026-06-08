/**
 * GET  /api/companies   — list companies with optional filters + pagination
 * POST /api/companies   — create a new company
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getCompanies, createCompany } from "@outreach/core/src/companiesService";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search") || "";
  const sizeFilter = searchParams.get("size") || "";
  const industryFilter = searchParams.get("industry") || "";
  const listId = searchParams.get("listId") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(200, parseInt(searchParams.get("limit") || "50", 10));

  try {
    const res = await getCompanies(userId, {
      search,
      sizeFilter,
      industryFilter,
      listId: listId || undefined,
      page,
      limit,
    });
    return NextResponse.json({
      success: true,
      ...res,
    });
  } catch (err: any) {
    console.error("[GET /api/companies]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, string>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.name?.trim()) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  try {
    const data = await createCompany(userId, {
      name: body.name.trim(),
      website: body.website?.trim() || null,
      industry: body.industry?.trim() || null,
      companySize: body.companySize?.trim() || null,
      linkedinUrl: body.linkedinUrl?.trim() || null,
      country: body.country?.trim() || null,
      state: body.state?.trim() || null,
      city: body.city?.trim() || null,
    });
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/companies]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
