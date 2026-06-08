/**
 * GET    /api/templates/[id]   — fetch a single template
 * PATCH  /api/templates/[id]   — update name/content
 * DELETE /api/templates/[id]   — delete
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import {
  getTemplateById,
  updateTemplate,
  deleteTemplate,
} from "@outreach/core/src/templateService";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const data = await getTemplateById(id, userId);
    if (!data) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[GET /api/templates/[id]]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  let body: { name?: string; content?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const updateData: Record<string, string> = {};
    if (body.name?.trim()) updateData.name = body.name.trim();
    if (body.content?.trim()) updateData.content = body.content.trim();

    const data = await updateTemplate(id, userId, updateData);
    if (!data) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[PATCH /api/templates/[id]]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    await deleteTemplate(id, userId);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[DELETE /api/templates/[id]]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
