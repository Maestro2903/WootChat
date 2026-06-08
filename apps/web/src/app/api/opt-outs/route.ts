/**
 * GET  /api/opt-outs          — list leads with stopped_reason set
 * PATCH /api/opt-outs/[id]   — handled in [id]/route.ts
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getOptOuts } from "@outreach/core/src/optOutsService";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search") || "";

  try {
    const data = await getOptOuts(userId, search);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[GET /api/opt-outs]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
