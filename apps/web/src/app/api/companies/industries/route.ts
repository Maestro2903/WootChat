/**
 * GET /api/companies/industries — return distinct non-null industry values for this user
 */

import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getIndustries } from "@outreach/core/src/companiesService";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getIndustries(userId);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[GET /api/companies/industries]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
