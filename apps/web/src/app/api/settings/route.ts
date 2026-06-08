import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getSettings, upsertSettings } from "@outreach/core/src/settingsService";
import { toCamelCase, toSnakeCase } from "@/lib/dbMapping";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getSettings(userId);
    // Convert back to snake_case for the frontend UI compatibility
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error("[GET /api/settings]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    // Convert frontend's snake_case fields to camelCase for the service layer
    const camelBody = toCamelCase(body);
    const data = await upsertSettings(userId, camelBody);
    
    // Return snake_case to the frontend
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error("[PATCH /api/settings]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
