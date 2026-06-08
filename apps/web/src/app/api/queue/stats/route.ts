import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getQueueStats } from "@outreach/core/src/queueService";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getQueueStats(userId);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    console.error("[Queue Stats API] Error fetching stats:", err);
    return NextResponse.json({ error: "Failed to fetch queue stats" }, { status: 500 });
  }
}
