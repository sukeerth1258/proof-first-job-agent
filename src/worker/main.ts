import { driver } from "@/server/db";
import { env } from "@/server/env";
import { scheduleRecurring } from "@/server/handlers";
import { logError } from "@/server/ops";
import { drain } from "@/server/queue";

/** A long-running alternative to the schedule in vercel.json. Any number can run side by side. */
let stopping = false;
for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => { stopping = true; });

env();
console.log("Worker started");
let lastPlan = 0;
while (!stopping) {
  try {
    if (Date.now() - lastPlan > 60_000) { await scheduleRecurring(); lastPlan = Date.now(); }
    const ran = await drain({ budgetMs: 30_000 });
    if (ran) console.log(`Finished ${ran} job${ran === 1 ? "" : "s"}`);
  } catch (e) {
    await logError("worker", e);
  }
  if (!stopping) await new Promise((r) => setTimeout(r, 1_000));
}
await driver().close();
console.log("Worker stopped");
