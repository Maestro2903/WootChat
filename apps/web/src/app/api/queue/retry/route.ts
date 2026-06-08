import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { retryJob } from "@outreach/core/src/queueService";

export async function POST(request: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { jobId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { jobId } = body;
  if (!jobId) {
    return NextResponse.json({ error: "Missing jobId in request body" }, { status: 400 });
  }

  try {
    await retryJob(userId, jobId);
    return NextResponse.json({
      success: true,
      message: `Job ${jobId} successfully sent to retry queue.`,
    });
  } catch (err: any) {
    console.error(`[Queue Retry API] Error retrying Job ID ${jobId}:`, err.message);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
