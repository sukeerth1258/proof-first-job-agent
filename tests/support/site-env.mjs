// Settings for the test site. Every value is made up and works only on this computer.
export const PORT = 3100, SITE = `http://localhost:${PORT}`, PG_PORT = 54339, API_PORT = 54331, OUTBOX = ".local-test/outbox.jsonl";
// A space counts as "not set", and stops a real key in .env.local from being picked up.
const unset = " ";
export const siteEnv = {
  TEST_SITE: "1", NEXT_DIST_DIR: ".next-test", NEXT_TELEMETRY_DISABLED: "1",
  APP_URL: SITE, DATABASE_URL: `postgres://postgres:local@127.0.0.1:${PG_PORT}/postgres`, DATABASE_POOL_MAX: "8",
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${API_PORT}`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local", SUPABASE_SECRET_KEY: "sb_secret_local",
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"), CRON_SECRET: "test-site-cron-secret",
  ANTHROPIC_API_KEY: "test-site-claude", ANTHROPIC_MODEL: "claude-opus-5-6", HUNTER_API_KEY: "test-site-hunter",
  GOOGLE_CLIENT_ID: "test-site-google", GOOGLE_CLIENT_SECRET: "test-site-google-secret",
  RAZORPAY_KEY_ID: "rzp_test_site", RAZORPAY_KEY_SECRET: "test-site-razorpay-secret", RAZORPAY_WEBHOOK_SECRET: "test-site-webhook-secret",
  ADZUNA_APP_ID: unset, ADZUNA_APP_KEY: unset, JSEARCH_API_KEY: unset, APOLLO_API_KEY: unset, SNOV_CLIENT_ID: unset, SNOV_CLIENT_SECRET: unset, GITHUB_TOKEN: unset, EXTENSION_ID: unset, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  LOCAL_DIR: ".local-test", LOCAL_PG_PORT: String(PG_PORT), LOCAL_API_PORT: String(API_PORT),
};
