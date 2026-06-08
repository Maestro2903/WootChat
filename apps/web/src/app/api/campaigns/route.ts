import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getCampaigns, createCampaign } from "@outreach/core/src/campaignService";
import { toSnakeCase } from "@/lib/dbMapping";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getCampaigns(userId);
    // Return snake_case structure because list views expect snake_case fields
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error("[GET /api/campaigns]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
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

  const { name, messageTemplate } = body;

  if (!name || !messageTemplate) {
    return NextResponse.json({ error: "name and messageTemplate are required" }, { status: 400 });
  }

  try {
    const data = await createCampaign(userId, {
      name,
      messageTemplate,
      mediaUrl: body.mediaUrl,
      mediaType: body.mediaType,
      dailyLimit: body.dailyLimit,
      minDelay: body.minDelay,
      maxDelay: body.maxDelay,
    });
    // Return snake_case structure to keep consistency with the client expectations
    return NextResponse.json({ success: true, data: toSnakeCase(data) }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/campaigns]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
