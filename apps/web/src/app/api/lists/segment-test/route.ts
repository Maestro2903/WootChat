/**
 * POST /api/lists/segment-test
 * Preview how many companies match a given industry/size filter before creating a smart list.
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { testSegment } from "@outreach/core/src/listsService";

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { industry?: string; size?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const res = await testSegment(userId, {
      industry: body.industry,
      size: body.size,
    });
    return NextResponse.json({ success: true, data: res });
  } catch (err: any) {
    console.error("[POST /api/lists/segment-test]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
