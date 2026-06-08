import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { deleteLead } from "@outreach/core/src/leadService";

type Params = { params: Promise<{ leadId: string }> };

export async function DELETE(_req: Request, { params }: Params) {
  const { leadId } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const res = await deleteLead(userId, leadId);
    return NextResponse.json({ success: true, data: res });
  } catch (err: any) {
    console.error(`[DELETE /api/leads/${leadId}]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
