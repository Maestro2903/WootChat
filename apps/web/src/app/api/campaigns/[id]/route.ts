import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getCampaignById, updateCampaign, deleteCampaign } from "@outreach/core/src/campaignService";
import { toSnakeCase } from "@/lib/dbMapping";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getCampaignById(id, userId);
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error(`[GET /api/campaigns/${id}]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const data = await updateCampaign(id, userId, body);
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error(`[PATCH /api/campaigns/${id}]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await deleteCampaign(id, userId);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error(`[DELETE /api/campaigns/${id}]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
