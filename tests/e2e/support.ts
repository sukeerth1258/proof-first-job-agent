import { expect, test as base, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import type { Account } from "../support/accounts";
import { OUTBOX, SITE } from "../support/site-env.mjs";

export { expect };
export const session = (a: Account) => `.local-test/sessions/${a}.json`;
export const signedIn = (a: Account) => ({ storageState: session(a) });

/** Every page is watched: an error in the console fails the test, and so does reaching for a site off this computer. */
export const test = base.extend({
  context: async ({ context }, run) => {
    const problems: string[] = [];
    context.on("weberror", (e) => problems.push(e.error().message));
    // A refused request is the server doing its job. Tests check what the page says about it.
    context.on("console", (m) => { if (m.type() === "error" && !/server responded with a status of 4\d\d/.test(m.text())) problems.push(m.text().slice(0, 600)); });
    await context.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => { problems.push(`Reached for ${r.request().url()}`); return r.abort(); });
    await run(context);
    expect(problems).toEqual([]);
  },
});

/** Google's consent page, as far as we need it: someone reads it and presses a button. */
export async function google(c: BrowserContext, answer: "Allow" | "Cancel" = "Allow") {
  await c.route("**/api/oauth/google/start*", async (r) => {
    const to = new URL((await r.fetch({ maxRedirects: 0 })).headers().location!), q = to.searchParams, back = `${q.get("redirect_uri")}?state=${encodeURIComponent(q.get("state")!)}`;
    expect(to.origin).toBe("https://accounts.google.com");
    return r.fulfill({ contentType: "text/html", body: `<title>Stand-in for Google</title><h1>${q.get("scope")}</h1><a href="${back}&${answer === "Allow" ? "code=test" : "error=access_denied"}">${answer}</a>` });
  });
}
/** Holds until it registers, as a person would. Given a time, lets go early. */
export async function hold(b: Locator, ms?: number) {
  const page = b.page();
  await b.scrollIntoViewIfNeeded(); await b.hover(); await page.mouse.down();
  if (ms) await page.waitForTimeout(ms);
  else { await expect(b.page().locator('[data-hold="holding"]')).toHaveCount(1); await page.waitForFunction(() => !document.querySelector('[data-hold="holding"]'), undefined, { polling: 50 }); }
  await page.mouse.up();
}
/** Calls the site the way its own pages do. For setting a scene, never for the thing being tested. */
export const rpc = <T = unknown>(page: Page, name: string, input: unknown): Promise<T> => page.evaluate(async ([n, i]) => {
  const r = await fetch(`/api/rpc/${n}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(i) }), b = await r.json();
  if (b.error) throw new Error(`${n}: ${b.error.code}: ${b.error.message}`);
  return b.data;
}, [name, input] as const) as Promise<T>;
/** Messages the stand-in for Gmail accepted. */
export const outbox = (to: string) => (existsSync(OUTBOX) ? readFileSync(OUTBOX, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { to: string; raw: string }).filter((m) => m.to.includes(to)).map((m) => ({ ...m, text: textOf(m.raw) })) : []);
const textOf = (raw: string) => Buffer.from(/Content-Type: text\/plain[^]*?\r\n\r\n([A-Za-z0-9+/=\r\n]+)/.exec(raw)?.[1] ?? "", "base64").toString();
export const said = (page: Page, text: string | RegExp) => expect(page.getByRole("listitem").filter({ hasText: text }).first()).toBeVisible();
export { SITE };
