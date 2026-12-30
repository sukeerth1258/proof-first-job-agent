import { Document, Packer, Paragraph } from "docx";
import { readFileSync } from "node:fs";
import { expect, rpc, said, signedIn, test } from "./support";

test.use(signedIn("write"));
test.describe.configure({ mode: "serial" });
let resume = "", address = "";

test("tailors a resume with Claude and leaves out what can't be backed up", async ({ page }) => {
  await page.goto("/resumes");
  await page.getByRole("button", { name: "New resume" }).click();
  await page.getByLabel("Which job is it for?").selectOption({ index: 1 });
  await page.getByRole("checkbox", { name: /Have Claude tailor/ }).check({ force: true });
  await page.getByRole("button", { name: "Make it" }).click();
  await page.waitForURL(/\/resumes\/[0-9a-f-]{36}/); resume = new URL(page.url()).pathname;
  await expect(page.locator("main").getByText("300%")).toHaveCount(0);
});
test("warns about a claim nothing supports, keeps every save, and brings one back", async ({ page }) => {
  await page.goto(resume);
  const summary = page.getByLabel("Summary").first(); await expect(summary).toHaveValue(/\w/);
  const before = await summary.inputValue();
  await summary.click(); await page.keyboard.press("Control+End"); await page.keyboard.type(" Raised revenue by 340% in a month.");
  await expect(page.getByText(/340/).nth(1)).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click(); await said(page, "Saved");
  await page.getByRole("button", { name: "Versions" }).click();
  await page.getByRole("button", { name: "Bring back" }).last().click(); await said(page, /Version 1 is back/);
  await page.reload();
  await expect(page.getByLabel("Summary").first()).toHaveValue(before);
});
test("downloads a real PDF and Word file", async ({ page }) => {
  await page.goto(resume);
  for (const [name, magic, ext] of [["PDF", "%PDF-", ".pdf"], ["Word", "PK", ".docx"]] as const) {
    const [f] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name, exact: true }).click()]);
    expect(f.suggestedFilename()).toContain(ext); expect(readFileSync(await f.path(), "latin1").startsWith(magic)).toBe(true);
  }
});
test("writes a letter for one job from confirmed work only", async ({ page }) => {
  await page.goto("/letters");
  await page.getByRole("button", { name: "New letter" }).click();
  await page.getByLabel("Which job is it for?").selectOption({ index: 1 });
  await page.getByRole("checkbox", { name: /Have Claude write/ }).check({ force: true });
  await page.getByRole("dialog").getByRole("button", { name: /Make it|Start|Write/ }).click();
  await page.waitForURL(/\/letters\/[0-9a-f-]{36}/);
  await expect(page.getByRole("textbox").filter({ hasText: /^Dear/ })).toBeVisible();
  await expect(page.locator("main").getByText("300%")).toHaveCount(0);
});
test("uses a claim only once it's confirmed", async ({ page }) => {
  await page.goto("/proof");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Two things to check.");
  await page.getByRole("button", { name: "That’s true" }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("One thing to check.");
});
test("reads an uploaded resume and asks before using any of it", async ({ page }) => {
  const doc = async (...lines: string[]) => ({ name: "resume.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: await Packer.toBuffer(new Document({ sections: [{ children: lines.map((l) => new Paragraph(l)) }] })) });
  const about = ["Meera Sample, backend engineer in Pune", "Built billing services and looked after the databases behind them for several years."];
  await page.goto("/proof");
  // The stand-in for Claude always answers "Rain gauge network". If the file doesn't say so, it isn't used.
  await page.locator('input[type="file"]').first().setInputFiles(await doc(...about));
  await expect.poll(async () => JSON.stringify(await rpc(page, "notices.list", {})), { timeout: 30_000 }).toContain("Nothing new found");
  await page.reload(); await expect(page.getByText("Rain gauge network")).toHaveCount(0);
  // Choosing a file before the page has come alive would go unnoticed. A person can't be that quick.
  await page.waitForFunction(() => { const i = document.querySelector('input[type="file"]'); return !!i && Object.keys(i).some((k) => k.startsWith("__reactProps")); });
  await page.locator('input[type="file"]').first().setInputFiles(await doc(...about, "Rain gauge network", "Reads 30 rain gauges every minute."));
  await expect(page.getByText("Rain gauge network").first()).toBeVisible({ timeout: 40_000 });
  // Something that isn't what its name says is refused.
  await page.locator('input[type="file"]').first().setInputFiles({ name: "resume.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") });
  await said(page, /PDF|file/);
});
test("publishes a portfolio anyone can open, then takes it down", async ({ page, browser }) => {
  await page.goto("/portfolio");
  address = (await page.getByRole("link", { name: /\/p\// }).getAttribute("href"))!;
  const out = await browser.newContext(), p = await out.newPage();
  await p.goto(address); await expect(p.getByRole("heading", { name: "Meera Sample" })).toBeVisible();
  await expect(p.getByText("sample@example.test")).toHaveCount(0);
  await page.getByRole("button", { name: "Take it down" }).click(); await said(page, "Your page is down");
  expect((await p.goto(address))!.status()).toBe(404);
  await out.close();
});
