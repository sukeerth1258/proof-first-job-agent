import { expect, hold, rpc, said, session, signedIn, test } from "./support";

test.describe("someone who isn't an administrator", () => {
  test.use(signedIn("fresh"));
  test("can't open or use any of it", async ({ page }) => {
    for (const p of ["", "/people", "/money", "/sources", "/providers", "/logs", "/settings"]) {
      await page.goto(`/admin${p}`);
      await expect(page.getByRole("navigation", { name: "Administration" }), p).toHaveCount(0);
      await expect(page.getByText("example.test")).toHaveCount(0);
    }
    await expect(rpc(page, "admin.setting", { key: "emergency_stop", value: true })).rejects.toThrow();
    await expect(rpc(page, "admin.sync", {})).rejects.toThrow();
  });
});
test.describe("an administrator", () => {
  test.describe.configure({ mode: "serial" });
  test.use(signedIn("admin"));
  test("reads the overview by keyboard, with the same numbers in a table", async ({ page }) => {
    await page.goto("/admin");
    const chart = page.getByRole("group", { name: "New people, day by day" }), last = chart.getByRole("button").last();
    await last.focus(); await page.keyboard.press("ArrowLeft");
    await expect(chart.getByRole("button").nth(12)).toBeFocused();
    await page.getByText("Show as a table").first().click();
    await expect(page.getByRole("table").first().getByRole("row")).toHaveCount(15);
  });
  test("gives credits with a reason the person can see", async ({ page, browser }) => {
    await page.goto("/admin/people?q=money@");
    await page.getByRole("button", { name: /^Give credits/ }).click();
    await page.getByLabel("Kind").selectOption("emails");
    await page.getByLabel("How many").fill("7");
    await page.getByLabel("Reason").fill("Sorry about Tuesday");
    await page.getByRole("button", { name: "Add credits" }).click();
    await said(page, "Credits added");
    const them = await browser.newContext({ storageState: session("money") }), p = await them.newPage();
    await p.goto("/billing");
    await expect(p.getByText("Sorry about Tuesday")).toBeVisible(); await expect(p.getByText("+7", { exact: true })).toBeVisible();
    await them.close();
  });
  test("suspends someone after a hold, shuts them out, and lets them back", async ({ page, browser }) => {
    await page.goto("/admin/people?q=guest@");
    await page.getByRole("button", { name: /^Suspend/ }).click();
    await hold(page.getByRole("button", { name: "Hold to suspend" }));
    await said(page, "is suspended");
    const them = await browser.newContext({ storageState: session("guest") }), p = await them.newPage();
    await p.goto("/dashboard"); await expect(p).toHaveURL(/suspended/);
    await page.getByRole("button", { name: /back in$/ }).click();
    await said(page, "can sign in again");
    await p.goto("/dashboard"); await expect(p).toHaveURL(/dashboard/);
    await them.close();
  });
  test("changes the price everywhere without touching code", async ({ page }) => {
    await page.goto("/admin/money");
    await page.getByLabel("Price a month (INR)").fill("599");
    await page.getByRole("button", { name: "Save Pro" }).click();
    await said(page, "Plan saved");
    await page.goto("/billing"); await expect(page.getByText("₹599")).toBeVisible();
    await page.goto("/admin/money");
    await page.getByLabel("Price a month (INR)").fill("499");
    await page.getByRole("button", { name: "Save Pro" }).click();
    await said(page, "Plan saved");
  });
  test("refuses a board that doesn't exist and switches a source off and on", async ({ page }) => {
    await page.goto("/admin/sources");
    await page.getByRole("button", { name: "Add an employer’s board" }).click();
    await page.getByLabel("Board name").fill("nothing-here"); await page.getByLabel("Company", { exact: true }).fill("Nothing Ltd");
    await page.getByRole("button", { name: "Check and add" }).click();
    await said(page, "has no public board called nothing-here");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Switch off Remotive" }).click();
    await said(page, "Remotive is off");
    await page.getByRole("button", { name: "Switch on Remotive" }).click();
    await said(page, "Remotive is on");
  });
  test("keeps a record of all of it", async ({ page }) => {
    await page.goto("/admin/logs");
    const record = page.getByRole("list", { name: "Audit record" });
    for (const t of ["Credits granted", "User suspended", "User active", "Source saved"]) await expect(record.getByText(t).first()).toBeVisible();
  });
});
