import { expect, google, hold, outbox, rpc, said, signedIn, test } from "./support";

test.use(signedIn("email"));
test.describe.configure({ mode: "serial" });
const TO = "ravi.placeholder@lanternfish.example";
let draft = "";

test("connects Gmail from an email and comes straight back to it", async ({ page, context }) => {
  await google(context);
  await page.goto("/email");
  await page.getByRole("listitem").filter({ hasText: "Engineering Intern application" }).getByRole("link", { name: "Ravi Placeholder" }).click();
  await page.waitForURL(/\/email\/[0-9a-f-]{36}$/);
  draft = new URL(page.url()).pathname;
  await expect(page.getByRole("button", { name: "Hold to send" })).toHaveCount(0);
  await page.getByRole("link", { name: "Connect Gmail" }).click();
  // Permission to send, and nothing that could read an inbox.
  await expect(page.getByRole("heading")).toHaveText("openid email https://www.googleapis.com/auth/gmail.send");
  await page.getByRole("link", { name: "Allow" }).click();
  await said(page, "Gmail is connected");
  await expect(page).toHaveURL(new RegExp(`${draft}$`));
  await expect(page.getByText("meera.sample@gmail.example")).toBeVisible();
});

test("keeps what's sent in step with what's on the page", async ({ page }) => {
  await page.goto(draft);
  await expect(page.getByRole("button", { name: "Hold to send" })).toBeVisible();
  await page.getByLabel("Message").click();
  await page.keyboard.press("Control+End"); await page.keyboard.type(" Edited in a browser.");
  await expect(page.getByText("Save your changes, then you can send it.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hold to send" })).toHaveCount(0);
  await page.getByRole("button", { name: "Save draft" }).click();
  await said(page, "Draft saved");
  await page.reload();
  await expect(page.getByLabel("Message")).toContainText("Edited in a browser.");
});

test("sends nothing on an early release or after an undo", async ({ page }) => {
  await page.goto(draft);
  await hold(page.getByRole("button", { name: "Hold to send" }), 500);
  await page.waitForTimeout(900);
  await expect(page.getByRole("heading", { name: "Leaving in a moment" })).toHaveCount(0);
  await hold(page.getByRole("button", { name: "Hold to send" }));
  await expect(page.getByRole("heading", { name: "Leaving in a moment" })).toBeVisible();
  await page.getByRole("complementary").or(page.locator("section")).getByRole("button", { name: /^Undo/ }).first().click();
  await said(page, "Stopped. It wasn’t sent");
  await page.waitForTimeout(6500);
  expect(outbox(TO)).toHaveLength(0);
  await expect(page.getByRole("button", { name: "Hold to send" })).toBeVisible();
});

test("sends exactly what was approved, once, and records it", async ({ page }) => {
  await page.goto(draft);
  // The same thing without holding, for anyone who can't.
  await page.getByRole("button", { name: "Confirm without holding" }).click();
  await page.getByRole("button", { name: "Send it" }).click();
  await expect(page.getByRole("heading", { name: "Sent", exact: true })).toBeVisible({ timeout: 25_000 });
  const mail = outbox(TO);
  expect(mail).toHaveLength(1);
  expect(mail[0]!.raw).toContain("List-Unsubscribe: <http://localhost:3100/u/");
  expect(mail[0]!.text).toContain("Edited in a browser.");
  expect(mail[0]!.text).toContain("If you'd rather not hear from me");
  await page.goto("/follow-ups");
  await expect(page.getByRole("listitem").filter({ hasText: "Engineering Intern" })).toBeVisible();
});

test("never guesses whether an unanswered email went out", async ({ page }) => {
  await page.goto("/email");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("One email may not have gone out.");
  await page.getByRole("link", { name: "Tell us what you find" }).click();
  await page.getByRole("button", { name: "It isn’t there" }).click();
  await said(page, "Your credit is back");
  await expect(page.getByRole("button", { name: "Hold to send" })).toBeVisible();
});

test("moves, drops and writes a follow-up", async ({ page }) => {
  await page.goto("/follow-ups");
  const ravi = page.getByRole("listitem").filter({ hasText: "Backend Engineer, Payments" });
  await ravi.getByRole("button", { name: "Move the follow-up with Ravi Placeholder" }).click();
  await ravi.getByRole("button", { name: "In three days" }).click();
  await said(page, /We’ll remind you on/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nobody to chase today.");
  const owen = page.getByRole("listitem").filter({ hasText: "Owen Invented" });
  await owen.getByRole("button", { name: "Let it go" }).click();
  await said(page, "We won’t remind you about Owen Invented");
  await ravi.getByRole("button", { name: "Write the follow-up" }).click();
  await page.waitForURL(/\/email\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Following up with Ravi Placeholder");
  await page.getByRole("button", { name: "Delete this draft" }).click();
  await hold(page.getByRole("dialog").getByRole("button", { name: "Hold to delete" }));
  await page.waitForURL(/\/email$/);
  await page.goto("/follow-ups");
  await expect(ravi.getByRole("button", { name: "Write the follow-up" })).toBeVisible();
});

test("lets the person who was written to stop all mail, from the link alone", async ({ page, browser }) => {
  // Someone of their own: opting out counts for every account on the site.
  await page.goto("/email");
  const companyId = await rpc<string>(page, "companies.add", { name: "Opt Out Works", website: "https://optout.example" });
  const id = await rpc<string>(page, "contacts.add", { companyId, name: "Pat Unwritten", title: "Engineering Manager", email: "pat@optout.example", sourceUrl: null });
  await page.goto(`/contacts?q=Pat`);
  await page.getByRole("button", { name: "Write to them" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Start the draft" }).click();
  await page.waitForURL(/\/email\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: "Confirm without holding" }).click();
  await page.getByRole("button", { name: "Send it" }).click();
  await expect(page.getByRole("heading", { name: "Sent", exact: true })).toBeVisible({ timeout: 25_000 });
  const link = /List-Unsubscribe: <([^>]+)>/.exec(outbox("pat@optout.example")[0]!.raw)![1]!;
  const stranger = await browser.newContext({ javaScriptEnabled: false }), p = await stranger.newPage();
  await p.goto(`${link.slice(0, -3)}abc`);
  await expect(p.getByRole("heading", { level: 1 })).toHaveText("This link doesn’t work");
  await p.goto(link);
  await expect(p.getByRole("heading", { level: 1 })).toHaveText("Would you rather not get these?");
  await p.getByRole("button", { name: "Stop all emails to me" }).click();
  await expect(p.getByText("Nobody using this site can email this address again.")).toBeVisible();
  await stranger.close();
  await page.goto("/contacts?q=Pat");
  await expect(page.getByText("they’ve asked not to be")).toBeVisible();
  await expect(page.getByRole("button", { name: "Write to them" })).toHaveCount(0);
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
});
