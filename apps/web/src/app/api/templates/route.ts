/**
 * GET  /api/templates        — list all templates for the current user
 * POST /api/templates        — create a new template
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getTemplates, createTemplate } from "@outreach/core/src/templateService";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getTemplates(userId);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[GET /api/templates]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { name?: string; content?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { name, content } = body;
  if (!name?.trim() || !content?.trim()) {
    return NextResponse.json(
      { error: "name and content are required" },
      { status: 400 }
    );
  }

  try {
    const data = await createTemplate(userId, { name: name.trim(), content: content.trim() });
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/templates]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
