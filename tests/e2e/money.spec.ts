import { createHmac } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import { siteEnv } from "../support/site-env.mjs";
import { expect, hold, rpc, said, session, signedIn, test } from "./support";

test.describe.configure({ mode: "serial" });
/** Razorpay's window, reduced to one payment. Signs it the way Razorpay does, or badly. */
async function checkout(c: BrowserContext, honest: boolean) {
  const sign = (id: string) => createHmac("sha256", honest ? siteEnv.RAZORPAY_KEY_SECRET! : "someone-else").update(`pay_browser1|${id}`).digest("hex");
  await c.exposeFunction("signFor", sign);
  await c.route("https://checkout.razorpay.com/v1/checkout.js", (r) => r.fulfill({ contentType: "text/javascript", body: `window.Razorpay = class { constructor(o) { this.o = o; } async open() { this.o.handler({ razorpay_payment_id: "pay_browser1", razorpay_subscription_id: this.o.subscription_id, razorpay_signature: await window.signFor(this.o.subscription_id) }); } };` }));
}
const PLAN = { id: "pro", name: "Pro", description: "For an active search.", priceMinor: 49900, active: true, allowances: { application_packs: 30, emails: 20, contact_lookups: 60, ai_documents: 150 } };

test.describe("moving to a paid plan", () => {
  test.use(signedIn("fresh"));
  test("refuses a payment that Razorpay didn't sign", async ({ page, context, browser }) => {
    const admin = await browser.newContext({ storageState: session("admin") }), a = await admin.newPage();
    await a.goto("/dashboard"); await rpc(a, "admin.plan", PLAN); await admin.close();
    await checkout(context, false);
    await page.goto("/billing");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You’re on Free.");
    await expect(page.getByText("₹499")).toBeVisible();
    await page.getByRole("button", { name: "Move to Pro" }).click();
    await said(page, "We couldn't verify that payment");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You’re on Free.");
  });
  test("starts the plan once the payment checks out", async ({ page, context }) => {
    await checkout(context, true);
    await page.goto("/billing");
    await page.getByRole("button", { name: "Move to Pro" }).click();
    await said(page, "You’re on Pro");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You’re on Pro.");
  });
});
test.describe("an existing plan", () => {
  test.use(signedIn("money"));
  test("keeps a spending limit and rejects nonsense", async ({ page }) => {
    await page.goto("/billing");
    await page.getByLabel(/Stop at/).fill("lots");
    await expect(page.getByText("Enter an amount from 0 to 1,000.")).toBeVisible();
    await page.getByLabel(/Stop at/).fill("5");
    await page.getByRole("button", { name: "Save" }).click();
    await said(page, "Limit saved");
    await page.reload();
    await expect(page.getByLabel(/Stop at/)).toHaveValue("5");
  });
  test("cancels after a hold and keeps the paid time", async ({ page }) => {
    await page.goto("/billing");
    await page.getByRole("button", { name: "Cancel plan" }).click();
    await hold(page.getByRole("button", { name: "Hold to cancel" }));
    await said(page, "Your plan won’t renew");
    await expect(page.getByText("It won’t renew. You keep it until")).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancel plan" })).toHaveCount(0);
  });
});
