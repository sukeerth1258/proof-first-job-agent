import { defineConfig } from "@playwright/test";
import { SITE } from "./tests/support/site-env.mjs";

/**
 * Runs against the test site: made-up data, and stand-ins for every outside service.
 * It's built and started for you, or used as it is if it's already running
 * (npm run test:site keeps one up while you work).
 */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  // The files run side by side. Inside a file, each test builds on the one before.
  workers: 4,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: SITE, channel: "chromium", viewport: { width: 1440, height: 900 }, trace: "retain-on-failure", actionTimeout: 10_000, navigationTimeout: 25_000,
    // No outside name resolves, so nothing here can reach a real service. Intercepting requests isn't enough: redirects slip past it.
    launchOptions: { args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"] },
  },
  projects: [{ name: "sign in", testMatch: /sign-in\.setup\.ts/ }, { name: "site", testMatch: /\.spec\.ts/, dependencies: ["sign in"] }],
  webServer: { command: "node tests/support/site.mjs", url: `${SITE}/api/health`, reuseExistingServer: true, timeout: 300_000, stdout: "pipe" },
});
