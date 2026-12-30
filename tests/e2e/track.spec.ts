import { readFileSync } from "node:fs";
import { expect, rpc, said, signedIn, test, hold } from "./support";

test.use(signedIn("track"));
test.describe.configure({ mode: "serial" });

test("counts only confirmed applications as sent, and filters by stage and words", async ({ page }) => {
  await page.goto("/tracker");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Four applications sent, three answers.");
  await expect(page.getByRole("region", { name: "Sending" }).getByText("Confirmation pending")).toBeVisible();
  await page.getByRole("link", { name: "Offers", exact: false }).first().click();
  await expect(page).toHaveURL(/stage=offer/);
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["Backend Developer"]);
  await page.goto("/tracker?q=tessera");
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(2);
  await page.goto("/tracker?q=nothing-like-this");
  await expect(page.getByText("Nothing matches “nothing-like-this”.")).toBeVisible();
});

test("records news with a note, and keeps it in the history", async ({ page }) => {
  await page.goto("/tracker?stage=sent");
  await page.getByRole("button", { name: "Update Backend Engineer, Payments" }).click();
  await page.getByLabel("They want to interview me").check();
  await page.getByLabel("Anything to remember").fill("Phone call first, says the browser test.");
  await page.getByRole("button", { name: "Save" }).click();
  await said(page, "Good news");
  await page.goto("/tracker?stage=interview");
  await page.getByRole("link", { name: "Backend Engineer, Payments" }).click();
  await expect(page.getByText("Phone call first, says the browser test.")).toBeVisible();
});

test("stacks a selection, offers only what fits, and deletes after a hold", async ({ page }) => {
  await page.goto("/tracker");
  const tray = page.getByRole("region", { name: "Selected" });
  const pick = (name: RegExp) => page.locator("label").filter({ has: page.getByRole("checkbox", { name }) }).click();
  await pick(/Select Engineering Intern/); await pick(/Select Growth Marketing Lead/);
  await expect(tray.getByText("2 applications")).toBeVisible();
  await expect(tray.getByRole("button", { name: "Prepare" })).toBeVisible();
  await pick(/Select Python Developer/);
  await expect(tray.getByText("3 applications")).toBeVisible();
  await tray.getByRole("button", { name: "3 applications" }).click();
  await tray.getByRole("button", { name: "Take out Engineering Intern" }).click();
  await tray.getByRole("button", { name: "Take out Growth Marketing Lead" }).click();
  await tray.getByRole("button", { name: "Delete" }).click();
  const b = page.getByRole("button", { name: "Hold to delete" });
  await hold(b, 400);
  await expect(b).toBeVisible();
  await hold(b);
  await said(page, "1 application deleted");
  await expect(page.getByRole("link", { name: "Python Developer" })).toHaveCount(0);
  await expect(tray).toHaveCount(0);
});

test("schedules an interview, practises for it and gets feedback", async ({ page }) => {
  await page.goto("/interviews");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Next, Quillmark (sample).");
  await page.getByRole("link", { name: "Practise for it" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Platform Engineer");
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await page.getByRole("textbox", { name: "Where" }).fill("https://meet.example/abc");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await said(page, "Interview saved");
  await expect(page.getByRole("link", { name: "https://meet.example/abc" })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Add to calendar" }).click()]);
  expect(file.suggestedFilename()).toBe("interview.ics"); expect(readFileSync(await file.path(), "utf8")).toContain("LOCATION:https://meet.example/abc");
  const practice = page.getByRole("region", { name: "Practice" });
  await practice.getByLabel("Your answer").fill("I rewrote the slow part first, and measured it before and after.");
  await practice.getByRole("button", { name: "Get feedback" }).click();
  await said(page, "Your feedback is ready");
  await expect(practice.getByText("What works")).toBeVisible();
  await practice.getByRole("button", { name: "Next question" }).click();
  await expect(practice.getByText("Question 2 of")).toBeVisible();
  await practice.getByLabel("Your answer").fill("Kept without feedback.");
  await practice.getByRole("button", { name: "Keep my answer" }).click();
  await said(page, "Answer kept");
  await expect(page.getByRole("heading", { name: "4 practice answers" })).toBeVisible();
});

test("adds another round from the interviews page", async ({ page }) => {
  await page.goto("/interviews");
  await page.getByRole("button", { name: "Add an interview" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Backend Developer/ }).click();
  await page.waitForURL(/\/interviews\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Nothing prepared yet")).toBeVisible();
  await page.getByRole("button", { name: "Prepare questions" }).click();
  await said(page, "questions ready");
  // Someone else's interview looks like one that doesn't exist.
  await expect(rpc(page, "interviews.prepare", { id: "00000000-0000-4000-8000-000000000000", useClaude: false })).rejects.toThrow("not_found");
});
