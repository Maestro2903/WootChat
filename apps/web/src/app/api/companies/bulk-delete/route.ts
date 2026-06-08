/**
 * POST /api/companies/bulk-delete — delete multiple companies by id array
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { deleteCompanies } from "@outreach/core/src/companiesService";

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { ids?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const ids = body.ids;
  if (!Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json({ error: "ids array is required" }, { status: 400 });
  }

  try {
    const { deleted } = await deleteCompanies(ids, userId);
    return NextResponse.json({ success: true, deleted });
  } catch (err: any) {
    console.error("[POST /api/companies/bulk-delete]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
