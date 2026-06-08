import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { updateFolder, deleteFolder } from "@outreach/core/src/folderService";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  let body: { name?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { name } = body;
  if (!name?.trim()) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  try {
    const folder = await updateFolder(id, userId, name.trim());
    return NextResponse.json({ success: true, data: folder });
  } catch (err: any) {
    console.error(`[PUT /api/folders/${id}]`, err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const result = await deleteFolder(id, userId);
    return NextResponse.json({ success: true, data: result });
  } catch (err: any) {
    console.error(`[DELETE /api/folders/${id}]`, err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
