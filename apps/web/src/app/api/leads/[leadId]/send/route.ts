import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { sendLead } from "@outreach/core/src/leadService";

type Params = { params: Promise<{ leadId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const { leadId } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let force = false;
  try {
    const body = await request.json();
    force = !!body.force;
  } catch {
    // body is optional
  }

  try {
    const res = await sendLead(userId, leadId, force);
    return NextResponse.json({ success: true, data: res });
  } catch (err: any) {
    console.error(`[POST /api/leads/${leadId}/send]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
