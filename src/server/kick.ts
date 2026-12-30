import "server-only";
import { after } from "next/server";
import { config, logError } from "./ops";
import { drain } from "./queue";

/**
 * Starts queued work as soon as the reply has gone, so nobody waits for the next
 * scheduled run. If this process dies first, the schedule picks the work up.
 */
export function kick(work: "now" | "undo") {
  after(async () => {
    try {
      if (work === "undo") {
        const seconds = await config("approval_undo_seconds", 10);
        await new Promise((r) => setTimeout(r, seconds * 1000 + 500));
      }
      await drain({ budgetMs: 240_000 });
    } catch (e) {
      await logError("kick", e);
    }
  });
}
