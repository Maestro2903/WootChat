function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export const env = {
  redisHost: process.env.REDIS_HOST || 'localhost',
  redisPort: parseInt(process.env.REDIS_PORT || '6379', 10),
  redisUsername: process.env.REDIS_USERNAME || 'default',
  redisPassword: requireEnv('REDIS_PASSWORD'),
  redisTls: process.env.REDIS_TLS === 'true',
  evolutionApiUrl: process.env.EVOLUTION_API_URL || 'http://localhost:8080',
  evolutionApiKey: requireEnv('EVOLUTION_API_KEY'),
  evolutionInstanceName: process.env.EVOLUTION_INSTANCE_NAME || 'default',
  BULLMQ_CONCURRENCY: parseInt(process.env.BULLMQ_CONCURRENCY || '5', 10),
  uploadDir: process.env.UPLOAD_DIR || './uploads',
};
