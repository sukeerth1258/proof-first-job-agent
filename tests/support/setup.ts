import { vi } from "vitest";
vi.mock("server-only", () => ({}));
Object.assign(process.env, {
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgres://unused",
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test",
  SUPABASE_SECRET_KEY: "test",
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  CRON_SECRET: "test-cron-secret-value",
});
