import { expect, hold, said, signedIn, test } from "./support";

test.use(signedIn("apply"));
test.describe.configure({ mode: "serial" });
let app = "";

test("can't be approved until their required question is answered", async ({ page }) => {
  await page.goto("/approvals");
  await page.getByRole("link", { name: /^Software Engineer, Data/ }).click();
  await expect(page.getByText("Answer 1 required question.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hold to approve" })).toBeDisabled();
  await page.getByRole("link", { name: "Edit", exact: true }).last().click();
  await page.waitForURL(/applications\//); app = new URL(page.url()).pathname;
  await page.getByLabel("What is your notice period?").fill("30 days"); await page.getByLabel("What is your notice period?").blur();
  await expect(page.getByText("Answer 1 required question.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Hold to approve" })).toBeEnabled();
  // What stands behind the claims is there to look at, and it's clear that it isn't sent.
  const proof = page.getByRole("region", { name: "Proof and supporting files" });
  await expect(proof.getByRole("link", { name: /Source code/ })).toHaveAttribute("href", "https://example.test/night-bus");
  await expect(proof).toContainText("We don’t send it.");
});
test("needs a full hold, and can be undone", async ({ page }) => {
  await page.goto(app);
  await hold(page.getByRole("button", { name: "Hold to approve" }), 450);
  await page.waitForTimeout(700);
  await expect(page.getByRole("heading", { name: "Ready for your decision" })).toBeVisible();
  await hold(page.getByRole("button", { name: "Hold to approve" }));
  await page.getByRole("button", { name: /^Undo/ }).first().click();
  await said(page, "Approval undone. Nothing was sent");
  await expect(page.getByRole("button", { name: "Hold to approve" })).toBeVisible();
});
test("can be approved from the keyboard without holding", async ({ page }) => {
  await page.goto(app);
  await page.getByRole("button", { name: "Confirm without holding" }).focus(); await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Approve it" }).focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /^Undo/ }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Approved. Now send it" })).toBeVisible({ timeout: 20_000 });
});
test("is never called sent until the person says their page confirmed it", async ({ page, context }) => {
  await page.goto(app);
  await page.getByRole("button", { name: "Show me what I need" }).click();
  await said(page, "Ready. Everything’s laid out below");
  // The official page, the approved words, and still not sent.
  const link = page.getByRole("link", { name: /^Open Tessera Freight/ });
  await expect(link).toHaveAttribute("href", /^https:\/\/job-boards\.greenhouse\.io\/.*for=sample-tessera/);
  await expect(page.getByText("30 days").first()).toBeVisible();
  const check = await context.newPage();
  await check.goto("/tracker?stage=sent"); await expect(check.getByRole("link", { name: "Software Engineer, Data" })).toHaveCount(0);
  await page.getByRole("button", { name: "Yes, I applied" }).click();
  const note = page.getByLabel("What did their page or email say?"); if (await note.isVisible().catch(() => false)) await note.fill("Reference TF-204");
  const go = page.getByRole("dialog").getByRole("button", { name: /applied|record|save/i }); if (await go.count()) await go.first().click();
  await said(page, "Recorded as submitted");
  await expect(page.getByText("You told us").first()).toBeVisible();
  await check.goto("/tracker?stage=sent"); await expect(check.getByRole("link", { name: "Software Engineer, Data" })).toBeVisible();
});
test("records it when an application didn't go through", async ({ page }) => {
  await page.goto("/submit");
  await page.getByRole("link", { name: /^API Engineer/ }).click();
  await page.getByRole("button", { name: "No, it didn’t" }).click();
  await said(page, "Noted. It isn’t marked as sent");
  await page.goto("/tracker?stage=sending");
  await expect(page.getByRole("listitem").filter({ hasText: "API Engineer" }).getByText("Application failed")).toBeVisible();
});
