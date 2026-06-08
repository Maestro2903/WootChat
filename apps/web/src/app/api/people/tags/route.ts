import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getUniqueTags } from "@outreach/core/src/peopleService";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getUniqueTags(userId);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[GET /api/people/tags]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
