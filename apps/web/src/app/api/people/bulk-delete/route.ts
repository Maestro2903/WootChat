import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { deletePeople } from "@outreach/core/src/peopleService";

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { ids?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(body.ids) || body.ids.length === 0) {
    return NextResponse.json({ error: "ids must be a non-empty array" }, { status: 400 });
  }

  try {
    const res = await deletePeople(userId, body.ids);
    return NextResponse.json({ success: true, ...res });
  } catch (err: any) {
    console.error("[POST /api/people/bulk-delete]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
