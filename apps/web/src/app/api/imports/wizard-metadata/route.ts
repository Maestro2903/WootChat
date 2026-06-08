/**
 * GET /api/imports/wizard-metadata?entityType=people|company
 * Returns campaigns + lists needed to configure the CSV import wizard.
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getWizardMetadata } from "@outreach/core/src/importsService";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const entityType = searchParams.get("entityType") as "people" | "company" | null;

  if (!entityType || !["people", "company"].includes(entityType)) {
    return NextResponse.json({ error: "entityType must be 'people' or 'company'" }, { status: 400 });
  }

  try {
    const data = await getWizardMetadata(userId, entityType);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[GET /api/imports/wizard-metadata]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
