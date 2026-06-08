import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getPeople, createPerson } from "@outreach/core/src/peopleService";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search") || "";
  const companyId = searchParams.get("companyId") || "";
  const tag = searchParams.get("tag") || "";
  const listId = searchParams.get("listId") || "";
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(200, parseInt(searchParams.get("limit") || "15", 10));

  try {
    const res = await getPeople(userId, {
      search,
      companyId,
      tag,
      listId: listId || undefined,
      page,
      limit,
    });
    return NextResponse.json({ success: true, ...res });
  } catch (err: any) {
    console.error("[GET /api/people]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const data = await createPerson(userId, body);
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/people]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
