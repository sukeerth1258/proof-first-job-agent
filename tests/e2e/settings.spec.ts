import { readFileSync } from "node:fs";
import { expect, google, hold, rpc, said, signedIn, test } from "./support";

test.use(signedIn("settings"));
test.describe.configure({ mode: "serial" });

test("says plainly when Google permission wasn't given, then connects and disconnects", async ({ page, context }) => {
  await google(context, "Cancel");
  await page.goto("/settings");
  await page.getByRole("link", { name: "Connect Gmail" }).click();
  await page.getByRole("link", { name: "Cancel" }).click();
  await expect(page.getByText("You didn’t give permission, so nothing was connected.")).toBeVisible();
  await context.unroute("**/api/oauth/google/start*"); await google(context);
  await page.getByRole("link", { name: "Connect Gmail" }).click();
  await page.getByRole("link", { name: "Allow" }).click();
  await said(page, "Gmail is connected");
  await page.getByRole("button", { name: "Disconnect Gmail" }).click();
  await hold(page.getByRole("button", { name: "Hold to disconnect" }));
  await said(page, "Gmail is disconnected");
  await expect(page.getByRole("link", { name: "Connect Gmail" })).toBeVisible();
});
test("keeps the chosen theme after a reload", async ({ page }) => {
  await page.goto("/settings");
  for (const [name, value, scheme] of [["Dark", "dark", "dark"], ["Light", "light", "light"]] as const) {
    await page.locator("#theme").getByText(name, { exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", value);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", value);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(scheme);
  }
});
test("makes a helper code once and can take it back", async ({ page }) => {
  await page.goto("/settings#extension");
  await page.getByRole("button", { name: "Make a code" }).click();
  await expect(page.getByLabel("Connection code")).toHaveValue(/.{30,}/);
  await page.reload();
  await expect(page.getByLabel("Connection code")).toHaveCount(0);
  await page.getByRole("button", { name: "Disconnect the helper" }).click();
  await said(page, "The helper is disconnected");
});
test("pauses everything and turns it back on", async ({ page }) => {
  await page.goto("/settings");
  await page.locator("#stop").getByRole("button", { name: "Stop everything" }).click();
  await expect(page.getByText("You've stopped everything.")).toBeVisible();
  await page.locator("#stop").getByRole("button", { name: "Turn back on" }).click();
  await expect(page.getByText("You've stopped everything.")).toHaveCount(0);
});
test("hands over the data, then deletes the account for good", async ({ page }) => {
  await page.goto("/settings");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download my data" }).click()]);
  const data = JSON.parse(readFileSync(await file.path(), "utf8")) as { applications: unknown[] };
  expect(data.applications.length).toBeGreaterThan(5); expect(JSON.stringify(data)).not.toContain("refresh_token");
  await expect(rpc(page, "account.delete", { confirm: "DELETE" })).rejects.toThrow("active_plan");
  await rpc(page, "billing.cancel", {});
  await page.getByRole("button", { name: "Delete my account" }).click();
  const b = page.getByRole("button", { name: "Hold to delete my account" });
  await expect(b).toHaveAttribute("aria-disabled", "true");
  await page.getByLabel("Type DELETE to go on").fill("DELETE");
  await hold(b);
  await page.waitForURL((u) => !u.pathname.startsWith("/settings"));
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/sign-in/);
});
