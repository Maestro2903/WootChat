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

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  let body: { jobId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { jobId } = body;
  if (!jobId) {
    return Response.json({ error: "Missing jobId in request body" }, { status: 400 });
  }

  const messageQueue = getMessageQueue();

  try {
    const job = await messageQueue.getJob(jobId);
    if (!job) {
      return Response.json({ error: "Job not found" }, { status: 404 });
    }

    // Verify tenant ownership before allowing retry
    if (job.data?.ownerId !== userId) {
      return Response.json({ error: "Forbidden: You do not own this job" }, { status: 403 });
    }

    // Retry the job
    await job.retry();
    console.log(`[Queue Retry API] Retry triggered successfully for Job ID: ${jobId}`);

    return Response.json({
      success: true,
      message: `Job ${jobId} successfully sent to retry queue.`,
    });
  } catch (err: any) {
    console.error(`[Queue Retry API] Error retrying Job ID ${jobId}:`, err.message);
    return Response.json({ error: "Failed to retry job" }, { status: 500 });
  } finally {
    await messageQueue.close();
  }
}
