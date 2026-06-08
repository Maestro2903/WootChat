import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getSteps, upsertSteps } from "@outreach/core/src/campaignStepService";
import { toSnakeCase } from "@/lib/dbMapping";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getSteps(id, userId);
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error(`[GET /api/campaigns/${id}/steps]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  const { id } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { steps: any[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(body.steps)) {
    return NextResponse.json({ error: "steps must be an array" }, { status: 400 });
  }

  try {
    const stepsInput = body.steps.map((s) => ({
      stepNumber: s.stepNumber,
      messageTemplate: s.messageTemplate,
      mediaUrl: s.mediaUrl,
      mediaType: s.mediaType,
      delayHours: s.delayHours,
    }));

    const data = await upsertSteps(id, userId, stepsInput);
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error(`[PUT /api/campaigns/${id}/steps]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
