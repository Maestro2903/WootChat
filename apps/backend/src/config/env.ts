import dotenv from 'dotenv';
import path from 'path';

// Load .env from project root
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

export const env = {
  // Server
  port: parseInt(process.env.BACKEND_PORT || '3001', 10),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',

  // Database — active connection string
  // To cut over to Supabase PostgreSQL, change DATABASE_URL in .env to the Supabase pooler URL.
  // The codebase requires no further changes for that cutover.
  databaseUrl: process.env.DATABASE_URL || 'postgresql://outreach:outreach@localhost:5432/outreach_db',

  // Supabase project config (used by auth middleware)
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '',
  // Service role key — used ONLY for server-side admin operations. Never exposed to frontend.
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',

  // Redis
  redisHost: process.env.REDIS_HOST || 'localhost',
  redisPort: parseInt(process.env.REDIS_PORT || '6379', 10),
  redisUsername: process.env.REDIS_USERNAME,
  redisPassword: process.env.REDIS_PASSWORD,

  // Evolution API
  evolutionApiUrl: process.env.EVOLUTION_API_URL || 'http://localhost:8080',
  evolutionApiKey: process.env.EVOLUTION_API_KEY || '',
  evolutionInstanceName: process.env.EVOLUTION_INSTANCE_NAME || 'outreach-instance',

  // Safety Settings
  dailyLimitDefault: parseInt(process.env.DAILY_LIMIT_DEFAULT || '30', 10),
  minDelaySeconds: parseInt(process.env.MIN_DELAY_SECONDS || '45', 10),
  maxDelaySeconds: parseInt(process.env.MAX_DELAY_SECONDS || '180', 10),
  cooldownMinMinutes: parseInt(process.env.COOLDOWN_MIN_MINUTES || '10', 10),
  cooldownMaxMinutes: parseInt(process.env.COOLDOWN_MAX_MINUTES || '20', 10),
  cooldownEveryMin: parseInt(process.env.COOLDOWN_EVERY_MIN || '15', 10),
  cooldownEveryMax: parseInt(process.env.COOLDOWN_EVERY_MAX || '20', 10),
  workingHourStart: parseInt(process.env.WORKING_HOUR_START || '7', 10),
  workingHourEnd: parseInt(process.env.WORKING_HOUR_END || '23', 10),

  // Uploads
  uploadDir: process.env.UPLOAD_DIR || path.resolve(__dirname, '../../../../uploads'),
  maxFileSizeMB: parseInt(process.env.MAX_FILE_SIZE_MB || '10', 10),
};
