import "server-only";
import { notFound } from "next/navigation";
import { AppError } from "./errors";

export const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type Search = Record<string, string | string[] | undefined>;
export const word = (v: string | string[] | undefined, max = 100) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
export const uuid = (v: string | string[] | undefined) => (typeof v === "string" && UUID.test(v) ? v : undefined);

/** Loads what a page with an id in its address shows. An id that's wrong, or someone else's, gets the ordinary "not here" page. */
export async function load<T>(id: string, run: () => Promise<T>): Promise<T> {
  if (!UUID.test(id)) notFound();
  try { return await run(); } catch (e) { if (e instanceof AppError && e.code === "not_found") notFound(); throw e; }
}
/** The same, for part of a page: null instead of a whole "not here" page. */
export async function maybe<T>(run: () => Promise<T>): Promise<T | null> {
  try { return await run(); } catch (e) { if (e instanceof AppError && e.code === "not_found") return null; throw e; }
}
