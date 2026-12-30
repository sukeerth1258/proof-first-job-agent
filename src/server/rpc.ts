import "server-only";
import type { z } from "zod";
import type { Viewer } from "./auth";

export interface Endpoint<I extends z.ZodType = z.ZodType, O = unknown> {
  input: I;
  admin?: boolean;
  /** [calls, seconds] per user. Defaults to 120 a minute. */
  limit?: [max: number, seconds: number];
  /** Starts the background worker once the reply has gone. "undo" waits for the undo window first. */
  work?: "now" | "undo";
  run(input: z.output<I>, viewer: Viewer): Promise<O>;
}
export const endpoint = <I extends z.ZodType, O>(e: Endpoint<I, O>) => e;
