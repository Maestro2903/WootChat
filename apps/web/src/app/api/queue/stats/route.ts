import { auth } from "@clerk/nextjs/server";
import { Queue } from "bullmq";

const connection = {
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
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
    const [waitingJobs, activeJobs, delayedJobs, failedJobs, completedJobs] = await Promise.all([
      messageQueue.getWaiting(),
      messageQueue.getActive(),
      messageQueue.getDelayed(),
      messageQueue.getFailed(),
      messageQueue.getCompleted(),
    ]);

    const isOwner = (job: any) => job.data?.ownerId === userId;

    const waiting = waitingJobs.filter(isOwner).length;
    const active = activeJobs.filter(isOwner).length;
    const delayed = delayedJobs.filter(isOwner).length;
    const failed = failedJobs.filter(isOwner).length;
    const completed = completedJobs.filter(isOwner).length;

    // Check if the queue itself is paused globally or just active
    const isPaused = await messageQueue.isPaused();

    return Response.json({
      success: true,
      data: {
        waiting,
        active,
        delayed,
        completed,
        failed,
        paused: isPaused,
      },
    });
  } catch (err: any) {
    console.error("[Queue Stats API] Error querying BullMQ stats:", err.message);
    return Response.json({ error: "Failed to fetch queue stats" }, { status: 500 });
  } finally {
    await messageQueue.close();
  }
}
