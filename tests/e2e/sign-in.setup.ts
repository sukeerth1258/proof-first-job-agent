import { test } from "@playwright/test";
import { COPIES, emailOf, SAMPLE_PASSWORD, type Account } from "../support/accounts";
import { session } from "./support";

for (const who of ["person", "admin", "fresh", ...COPIES] as Account[])
  test(`${who} signs in`, async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(emailOf(who));
    await page.getByLabel("Password", { exact: true }).fill(SAMPLE_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/sign-in"));
    await page.context().storageState({ path: session(who) });
  });
