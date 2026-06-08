import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { resumeCampaign } from "@outreach/core/src/campaignService";
import { toSnakeCase } from "@/lib/dbMapping";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await resumeCampaign(id, userId);
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error(`[POST /api/campaigns/${id}/resume]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
