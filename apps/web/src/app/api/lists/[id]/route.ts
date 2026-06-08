/**
 * DELETE /api/lists/[id]?type=people|company — delete a list
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { deletePeopleList, deleteCompanyList } from "@outreach/core/src/listsService";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, { params }: Params) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") as "people" | "company" | null;

  if (!type || !["people", "company"].includes(type)) {
    return NextResponse.json({ error: "type must be 'people' or 'company'" }, { status: 400 });
  }

  try {
    if (type === "people") {
      await deletePeopleList(id, userId);
    } else {
      await deleteCompanyList(id, userId);
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[DELETE /api/lists/[id]]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
