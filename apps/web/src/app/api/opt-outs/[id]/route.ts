/**
 * PATCH /api/opt-outs/[id]   — re-enable a lead (clear stopped_reason, reset status to pending)
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { removeOptOut } from "@outreach/core/src/optOutsService";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(_req: NextRequest, { params }: Params) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    await removeOptOut(id, userId);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[PATCH /api/opt-outs/[id]]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
