import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getFolders, createFolder } from "@outreach/core/src/folderService";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const folders = await getFolders(userId);
    return NextResponse.json({ success: true, data: folders });
  } catch (err: any) {
    console.error("[GET /api/folders]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
    const folder = await createFolder(userId, name.trim());
    return NextResponse.json({ success: true, data: folder }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/folders]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
