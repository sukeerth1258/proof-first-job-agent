import { expect, rpc, said, signedIn, test } from "./support";

test.use(signedIn("research"));
test.describe.configure({ mode: "serial" });

test("searches every source, shows each one's own result, and admits which failed", async ({ page }) => {
  await page.goto("/jobs");
  await page.getByLabel("Role or skill").fill("backend");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 had trouble" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Arbeitnow returned an error (503).")).toBeVisible();
  await expect(page.getByText("Not connected on this site: Adzuna and JSearch.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Backend Developer, Metering" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Python Developer" })).toHaveCount(0);
  // The filters are in the address, so a search can be shared or gone back to.
  await expect(page).toHaveURL(/q=backend/);
});
test("shows why a job looks suspicious, and won't prepare an application for it", async ({ page }) => {
  await page.goto("/jobs?q=developer"); await expect(page.getByRole("link", { name: /^Junior Developer, no inter/ })).toHaveCount(0);
  await page.goto("/companies?q=swiftcash"); await page.getByRole("link", { name: /^Swiftcash/ }).first().click();
  await page.getByRole("link", { name: /^Junior Developer, no inter/ }).first().click();
  await expect(page.getByText("Suspicious").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Is it genuine?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Prepare an application" })).toBeDisabled();
  // Asking the server directly gets the same answer.
  const id = /[0-9a-f-]{36}/.exec(page.url())![0], r = await rpc<{ started: number; skipped: string[] }>(page, "jobs.prepare", { ids: [id] });
  expect(r.started).toBe(0); expect(r.skipped.join()).toContain("suspicious");
});
test("prepares several jobs from the tray, and says which it left out", async ({ page }) => {
  await page.goto("/jobs");
  await page.getByRole("checkbox", { name: /Engineering Intern/ }).check({ force: true }); await page.getByRole("checkbox", { name: /Growth Marketing Lead/ }).check({ force: true }); await page.getByRole("checkbox", { name: /Backend Engineer, Payments/ }).check({ force: true });
  await expect(page.getByText("3 jobs", { exact: false }).last()).toBeVisible();
  await page.getByRole("button", { name: "Prepare applications" }).click();
  await said(page, /Preparing|started|being prepared/i);
  await expect(async () => { await page.goto("/approvals"); await expect(page.getByRole("link", { name: /^Engineering Intern/ }).first()).toBeVisible({ timeout: 1500 }); }).toPass({ timeout: 40_000 });
});
test("finds who's hiring, says how each address was found, and never calls a guess verified", async ({ page }) => {
  await page.goto("/companies?q=quillmark");
  await page.getByRole("link", { name: /Quillmark/ }).first().click();
  await expect(page.getByText("Owen Invented").first()).toBeVisible();
  await page.goto("/emails");
  const guess = page.getByRole("listitem").filter({ hasText: "tara.f@quillmark.example" }).first();
  await expect(guess.getByText("Guessed from a pattern")).toBeVisible(); await expect(guess.getByText("Not verified")).toBeVisible(); await expect(guess.getByText("Verified", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "owen" }).first().getByText("Accept-all")).toBeVisible();
  await guess.getByRole("button", { name: /Check it/ }).click();
  await expect(guess.getByText("Verified", { exact: true })).toBeVisible();
  await expect(guess.getByText("Guessed from a pattern")).toBeVisible();
});
test("adds a company by hand and reads its website", async ({ page }) => {
  await page.goto("/companies");
  await page.getByRole("button", { name: "Add a company" }).click();
  await page.getByRole("dialog").getByLabel(/^(Company|Name)/).fill("Harbour Trial (sample)"); await page.getByRole("dialog").getByLabel(/ebsite/).fill("harbour.example");
  await page.getByRole("dialog").getByRole("button", { name: "Add it" }).click();
  await said(page, "Added");
});
test("never writes to someone marked as not to be contacted", async ({ page }) => {
  await page.goto("/contacts?q=Kit");
  const kit = page.getByRole("listitem").filter({ hasText: "Kit Notreal" }).first();
  await kit.getByRole("button", { name: "Don’t contact" }).click();
  await said(page, "We won’t email Kit Notreal");
  await expect(kit.getByRole("button", { name: "Don’t contact" })).toHaveCount(0);
  // The server refuses too, whatever a page offers.
  const mine = JSON.stringify(await (await page.request.get("/api/export/account/me")).json()), at = mine.indexOf("kit@northlight.example");
  expect(at).toBeGreaterThan(0);
  const row = mine.slice(mine.lastIndexOf("{", at), mine.indexOf("}", at)), id = /"id":"([0-9a-f-]{36})"/.exec(row)![1];
  await expect(rpc(page, "email.draft", { contactEmailId: id, useClaude: false })).rejects.toThrow(/do_not_contact/);
});
