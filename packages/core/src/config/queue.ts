import { Queue } from 'bullmq';
import { env } from './env';

export const QUEUE_NAME = 'message-queue';

export const connection = {
  host: env.redisHost,
  port: env.redisPort,
  username: env.redisUsername,
  password: env.redisPassword,
  tls: env.redisTls ? {} : undefined,
};

export const messageQueue = new Queue(QUEUE_NAME, {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000,
    },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  },
});
