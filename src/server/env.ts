import "server-only";
import { z } from "zod";

const optional = z.string().trim().min(1).optional().catch(undefined);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url(),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  /** 32 random bytes, base64. Encrypts OAuth tokens and employer API keys. */
  ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64 encoded"),
  CRON_SECRET: z.string().min(16),
  ANTHROPIC_API_KEY: optional,
  ANTHROPIC_MODEL: z.string().default("claude-opus-5-6"),
  ADZUNA_APP_ID: optional,
  ADZUNA_APP_KEY: optional,
  JSEARCH_API_KEY: optional,
  JSEARCH_HOST: z.enum(["rapidapi", "openwebninja"]).default("rapidapi"),
  HUNTER_API_KEY: optional,
  APOLLO_API_KEY: optional,
  SNOV_CLIENT_ID: optional,
  SNOV_CLIENT_SECRET: optional,
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
  GITHUB_TOKEN: optional,
  EXTENSION_ID: optional,
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Environment is not configured correctly. ${problems}. See ENVIRONMENT_SETUP.md.`);
  }
  return (cached = parsed.data);
}

export const resetEnvForTests = () => { cached = undefined; };

export type ProviderId =
  | "anthropic" | "adzuna" | "jsearch" | "hunter" | "apollo" | "snov" | "gmail" | "razorpay";

const REQUIRED: Record<ProviderId, (keyof Env)[]> = {
  anthropic: ["ANTHROPIC_API_KEY"],
  adzuna: ["ADZUNA_APP_ID", "ADZUNA_APP_KEY"],
  jsearch: ["JSEARCH_API_KEY"],
  hunter: ["HUNTER_API_KEY"],
  apollo: ["APOLLO_API_KEY"],
  snov: ["SNOV_CLIENT_ID", "SNOV_CLIENT_SECRET"],
  gmail: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  razorpay: ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"],
};

export function missingCredentials(id: ProviderId): string[] {
  const e = env();
  return REQUIRED[id].filter((k) => !e[k]);
}
export const isConfigured = (id: ProviderId) => missingCredentials(id).length === 0;
