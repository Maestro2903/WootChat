import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getFailedJobs } from "@outreach/core/src/queueService";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const failedJobs = await getFailedJobs(userId, 0, 99);
    return NextResponse.json({ success: true, data: failedJobs });
  } catch (err: any) {
    console.error("[Queue Failed API] Error fetching failed jobs:", err);
    return NextResponse.json({ error: "Failed to fetch failed jobs" }, { status: 500 });
  }
}
