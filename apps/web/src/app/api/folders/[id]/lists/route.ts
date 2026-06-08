import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getFolderLists } from "@outreach/core/src/folderService";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    const lists = await getFolderLists(id);
    return NextResponse.json({ success: true, data: lists });
  } catch (err: any) {
    console.error(`[GET /api/folders/${id}/lists]`, err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
