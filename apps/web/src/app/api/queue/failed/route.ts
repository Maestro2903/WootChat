import { auth } from "@clerk/nextjs/server";
import { Queue } from "bullmq";

const connection = {
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
  username: process.env.REDIS_USERNAME || "default",
  password: process.env.REDIS_PASSWORD,
  tls: process.env.REDIS_TLS === "true" ? {} : undefined,
};

function getMessageQueue() {
  return new Queue("message-queue", {
    connection,
  });
}

export async function GET() {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const messageQueue = getMessageQueue();

  try {
    // Fetch the most recent 100 failed jobs only — bounded to prevent OOM.
    // getFailed(start, end) uses Redis LRANGE under the hood, so this is O(page_size)
    // not O(total_failed_jobs). Previously, getFailed() with no arguments fetched
    // every failed job ever, which would crash the process at scale.
    const failedJobs = await messageQueue.getFailed(0, 99);

    // Filter by Clerk ownerId and map to dashboard-friendly format
    const tenantFailed = failedJobs
      .filter((job: any) => job.data?.ownerId === userId)
      .map((job: any) => ({
        id: job.id,
        name: job.name,
        data: job.data,
        failedReason: job.failedReason || "Unknown error",
        attemptsMade: job.attemptsMade || 0,
        timestamp: job.timestamp || Date.now(),
      }));

    return Response.json({
      success: true,
      data: tenantFailed,
    });
  } catch (err: any) {
    console.error("[Queue Failed API] Error querying BullMQ failed jobs:", err.message);
    return Response.json({ error: "Failed to fetch failed jobs" }, { status: 500 });
  } finally {
    await messageQueue.close();
  }
}
