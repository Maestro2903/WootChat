/**
 * DELETE /api/companies/[id]  — delete a single company
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { deleteCompanies } from "@outreach/core/src/companiesService";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  try {
    await deleteCompanies([id], userId);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[DELETE /api/companies/[id]]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
