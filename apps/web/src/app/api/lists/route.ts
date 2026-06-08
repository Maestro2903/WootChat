/**
 * GET  /api/lists?type=people|company  — list people or company lists for the user
 * POST /api/lists                       — create a list
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import {
  getPeopleLists,
  getCompanyLists,
  createPeopleList,
  createCompanyList,
} from "@outreach/core/src/listsService";

export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") as "people" | "company" | null;

  if (!type || !["people", "company"].includes(type)) {
    return NextResponse.json({ error: "type must be 'people' or 'company'" }, { status: 400 });
  }

  try {
    const data = type === "people"
      ? await getPeopleLists(userId)
      : await getCompanyLists(userId);

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[GET /api/lists]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { name?: string; type?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { name, type } = body;
  if (!name?.trim()) return NextResponse.json({ error: "name is required" }, { status: 400 });
  if (!type || !["people", "company"].includes(type)) {
    return NextResponse.json({ error: "type must be 'people' or 'company'" }, { status: 400 });
  }

  try {
    const data = type === "people"
      ? await createPeopleList(userId, name.trim())
      : await createCompanyList(userId, name.trim());

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/lists]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
