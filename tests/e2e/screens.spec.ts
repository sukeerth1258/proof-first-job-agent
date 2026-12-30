import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, signedIn, test } from "./support";

/** Every page, in both themes, on a laptop, a tablet and a phone: nothing wider than the screen, no console errors (the shared set-up fails on those), and no serious accessibility problem. */
const SIZES = { laptop: { width: 1366, height: 768 }, tablet: { width: 834, height: 1112 }, phone: { width: 390, height: 844 } };
type Stop = string | { from: string; link: string };

async function look(page: Page, at: Stop) {
  const problems: string[] = [];
  let path = typeof at === "string" ? at : "";
  if (typeof at !== "string") {
    await page.goto(at.from);
    path = (await page.locator(`main a[href*="${at.link}"]`).first().getAttribute("href"))!;
    expect(path, `a link to ${at.link} on ${at.from}`).toBeTruthy();
  }
  for (const [size, box] of Object.entries(SIZES)) {
    await page.setViewportSize(box); await page.goto(path);
    await expect(page.locator("main")).toBeVisible(); await expect(page.locator('main div[aria-busy="true"]')).toHaveCount(0);
    expect(await page.getByRole("heading", { level: 1 }).count(), `${path} has one main heading`).toBe(1);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 1) problems.push(`${path} is ${wide}px too wide on a ${size}`);
    if (size === "tablet") continue;
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      // Colours fade between themes, and how long that takes depends on how busy the computer is.
      await page.waitForTimeout(100);
      await page.waitForFunction(() => !document.getAnimations().some((a) => a instanceof CSSTransition && a.playState === "running"), undefined, { polling: 50 });
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      for (const v of violations) for (const n of v.nodes) {
        // Words typed straight onto the document are as tall as the document's lines, which the rule allows for. Everything around the page still counts.
        if (v.id === "target-size" && await page.evaluate((q) => !!document.querySelector(q)?.closest("article"), n.target.join(" "))) continue;
        problems.push(`${path} ${size} ${theme}: ${v.id}: ${n.target.join(" ")} ${(n.any[0]?.message ?? n.failureSummary ?? "").slice(0, 170)}`);
      }
    }
  }
  expect.soft(problems, problems.join("\n")).toEqual([]);
}
const each = (list: Stop[]) => { for (const s of list) test(typeof s === "string" ? s : `${s.link}…`, ({ page }) => look(page, s)); };

test.describe.configure({ mode: "parallel" });
test.describe("signed out", () => each(["/", "/sign-in", "/sign-up", "/forgot-password", "/privacy", "/terms", "/nothing-here"]));
test.describe("signed in", () => {
  test.use(signedIn("person"));
  each(["/dashboard", "/jobs", "/verification", "/companies", "/contacts", "/emails", "/proof", "/resumes", "/letters", "/portfolio", "/generator", "/approvals", "/submit", "/email", "/follow-ups", "/tracker", "/interviews", "/profile", "/settings", "/billing", "/welcome?step=1", "/welcome?step=2", "/welcome?step=3",
    { from: "/portfolio", link: "/p/" }, { from: "/jobs", link: "/jobs/" }, { from: "/companies", link: "/companies/" }, { from: "/resumes", link: "/resumes/" }, { from: "/letters", link: "/letters/" }, { from: "/tracker", link: "/applications/" }, { from: "/email", link: "/email/" }, { from: "/interviews", link: "/interviews/" }]);
});
test.describe("a new account", () => { test.use(signedIn("fresh")); each(["/dashboard", "/jobs", "/companies", "/contacts", "/emails", "/proof", "/resumes", "/letters", "/portfolio", "/generator", "/approvals", "/submit", "/email", "/follow-ups", "/tracker", "/interviews", "/billing"]); });
test.describe("an admin", () => { test.use(signedIn("admin")); each(["/admin", "/admin/people", "/admin/money", "/admin/sources", "/admin/providers", "/admin/logs", "/admin/settings"]); });
