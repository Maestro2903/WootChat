import path from "node:path";
import dotenv from "dotenv";
import { defineConfig } from "prisma/config";

// Load .env from project root (two levels up from workers/message-worker/)
dotenv.config({ path: path.join(__dirname, "..", "..", ".env") });

export default defineConfig({
  earlyAccess: true,
  schema: path.join(__dirname, "prisma", "schema.prisma"),
  datasource: {
    url: process.env.DATABASE_URL || "postgresql://outreach:outreach@localhost:5432/outreach_db",
  },
});
