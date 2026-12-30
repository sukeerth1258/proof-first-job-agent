import { emailOf, SAMPLE_PASSWORD } from "../support/accounts";
import { API_PORT } from "../support/site-env.mjs";
import { expect, session, test } from "./support";

test.describe.configure({ mode: "serial" });
const WHO = `new-${Date.now().toString(36)}@example.test`, FIRST = "made-up-for-this-run-1", SECOND = "made-up-for-this-run-2";
/** The stand-in for Supabase keeps its emails instead of sending them. */
const linkFor = async (to: string) => { const all = (await (await fetch(`http://127.0.0.1:${API_PORT}/local/mail`)).json()) as { to: string }[], text = JSON.stringify(all.filter((m) => m.to === to).at(-1)); return /https?:\/\/[^"\\\s<>]+/.exec(text)![0].replace(/&amp;/g, "&"); };

test("signs up, sets up a profile and lands on jobs", async ({ page }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill("Noor Sample"); await page.getByLabel("Email").fill(WHO); await page.getByLabel("Password").fill(FIRST);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/welcome/);
  await expect(page.getByLabel("Full name")).toHaveValue("Noor Sample");
  await page.getByLabel("What you do, in a few words").fill("Backend engineer"); await page.getByLabel("City").fill("Pune"); await page.getByLabel("Country").selectOption("IN");
  await page.getByRole("button", { name: "Save and go on" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What have you already done?");
  await page.getByRole("button", { name: "Type something in instead" }).click();
  await page.getByRole("dialog").getByRole("combobox").or(page.getByRole("dialog").getByRole("radio", { name: "Skill" })).first().waitFor();
});
test("resets a forgotten password from the email, and the old one stops working", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(WHO); await page.getByRole("button", { name: "Send me a link" }).click();
  await expect(page.getByText(/on its way|check your|sent/i).first()).toBeVisible();
  await page.goto(await linkFor(WHO));
  await expect(page).toHaveURL(/reset-password/);
  await page.getByLabel(/password/i).first().fill(SECOND);
  await page.getByRole("button", { name: /save|password/i }).last().click();
  await expect(page).not.toHaveURL(/reset-password/);
  await page.context().clearCookies();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(WHO); await page.getByLabel("Password").fill(FIRST); await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible(); await expect(page).toHaveURL(/sign-in/);
  await page.getByLabel("Email").fill(WHO); await page.getByLabel("Password").fill(SECOND); await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/sign-in/);
});
test("sends signed-out visitors to sign in, and back afterwards", async ({ page }) => {
  for (const p of ["dashboard", "jobs", "approvals", "settings", "billing", "admin"]) { await page.goto(`/${p}`); await expect(page).toHaveURL(new RegExp(`/sign-in\\?next=%2F${p}`)); }
  expect((await page.request.post("/api/rpc/jobs.save", { data: { ids: [], saved: true } })).status()).toBeGreaterThanOrEqual(400);
});
test("keeps one person's things from another", async ({ browser }) => {
  const mine = await browser.newContext({ storageState: session("person") }), theirs = await browser.newContext({ storageState: session("fresh") }), a = await mine.newPage(), b = await theirs.newPage();
  await a.goto("/tracker"); await a.getByRole("heading", { level: 3 }).getByRole("link").first().click(); await a.waitForURL(/applications\//);
  const app = new URL(a.url()).pathname;
  await a.goto("/resumes"); const resume = await a.getByRole("heading", { level: 2 }).getByRole("link").first().getAttribute("href");
  for (const p of [app, resume!]) { await b.goto(p); await expect(b.getByText("Meera")).toHaveCount(0); await expect(b.getByRole("heading", { level: 1 })).toHaveText(/isn’t|not|can’t/); }
  expect(await b.evaluate((id) => fetch(`/api/export/resume/${id}?format=pdf`).then((r) => r.status), resume!.split("/").at(-1))).toBe(404);
  await mine.close(); await theirs.close();
});
test("tells a suspended person, and lets them no further", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(emailOf("suspended")); await page.getByLabel("Password").fill(SAMPLE_PASSWORD); await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/suspended/);
    for (const p of ["/dashboard", "/jobs", "/settings"]) { await page.goto(p); await expect(page).toHaveURL(/suspended/); }
});
