import "server-only";
import type { Snapshot } from "../services/applications";
import type { RenderedFile } from "../render/files";

export type SubmitOutcome = { status: "confirmed"; externalId: string | null; detail: string } | { status: "failed" | "unclear"; detail: string };
const [splitFirst, splitLast] = [(n: string) => n.trim().split(/\s+/)[0] ?? "", (n: string) => n.trim().split(/\s+/).slice(1).join(" ")];
const blob = (f: RenderedFile) => new Blob([new Uint8Array(f.bytes)], { type: f.mime });

async function post(url: string, body: FormData, headers: Record<string, string>): Promise<SubmitOutcome & { json?: unknown }> {
  let res: Response;
  try { res = await fetch(url, { method: "POST", body, headers, signal: AbortSignal.timeout(60_000), redirect: "error" }); }
  catch { return { status: "unclear", detail: "The employer's system didn't answer, so we don't know whether it arrived." }; }
  const text = (await res.text()).slice(0, 2000);
  let json: unknown;
  try { json = JSON.parse(text); } catch { json = undefined; }
  if (res.ok) return { status: "unclear", detail: "accepted", json };
  if (res.status >= 500) return { status: "unclear", detail: `The employer's system had an error (${res.status}), so we don't know whether it arrived.` };
  const message = (json as { error?: string; message?: string })?.error ?? (json as { message?: string })?.message;
  return { status: "failed", detail: `The employer's system refused it${typeof message === "string" ? `: ${message.slice(0, 300)}` : ` (${res.status})`}.` };
}

/** Uses a Job Board API key the employer issued. Greenhouse expects it as the Basic auth username. */
export async function submitGreenhouse(key: string, s: Snapshot, jobId: string, resume: RenderedFile, letter: RenderedFile | null): Promise<SubmitOutcome> {
  const f = new FormData();
  f.set("first_name", splitFirst(s.applicant.name)); f.set("last_name", splitLast(s.applicant.name)); f.set("email", s.applicant.email ?? "");
  if (s.applicant.phone) f.set("phone", s.applicant.phone);
  f.set("resume", blob(resume), resume.filename);
  if (letter) f.set("cover_letter", blob(letter), letter.filename);
  for (const a of s.answers) if (a.value && !["first_name", "last_name", "email", "phone", "resume", "cover_letter"].includes(a.name)) {
    if (a.type === "multiselect") for (const v of a.value.split("\n")) f.append(a.name.endsWith("[]") ? a.name : `${a.name}[]`, v);
    else f.set(a.name, a.value);
  }
  const r = await post(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(s.job.board!)}/jobs/${encodeURIComponent(jobId)}`, f, { authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}` });
  // A 2xx from this endpoint is Greenhouse accepting the application.
  if (r.detail !== "accepted") return r;
  return { status: "confirmed", externalId: null, detail: "Greenhouse accepted the application." };
}
export async function submitLever(key: string, s: Snapshot, postingId: string, resume: RenderedFile, letter: RenderedFile | null, letterText: string | null): Promise<SubmitOutcome> {
  const f = new FormData();
  f.set("name", s.applicant.name); f.set("email", s.applicant.email ?? ""); f.set("resume", blob(resume), resume.filename);
  if (s.applicant.phone) f.set("phone", s.applicant.phone);
  if (s.applicant.linkedin) f.set("urls[LinkedIn]", s.applicant.linkedin);
  if (s.applicant.github) f.set("urls[GitHub]", s.applicant.github);
  if (s.applicant.portfolio) f.set("urls[Portfolio]", s.applicant.portfolio);
  const org = s.answers.find((a) => a.name === "org")?.value, comments = s.answers.find((a) => a.name === "comments")?.value ?? (letter ? letterText : null);
  if (org) f.set("org", org);
  if (comments) f.set("comments", comments);
  const r = await post(`https://api.lever.co/v0/postings/${encodeURIComponent(s.job.board!)}/${encodeURIComponent(postingId)}?key=${encodeURIComponent(key)}`, f, {});
  if (r.detail !== "accepted") return r;
  const j = r.json as { ok?: boolean; applicationId?: string; error?: string } | undefined;
  if (j?.ok && j.applicationId) return { status: "confirmed", externalId: j.applicationId, detail: `Lever accepted it as application ${j.applicationId}.` };
  return j?.ok === false ? { status: "failed", detail: `Lever refused it${j.error ? `: ${j.error}` : ""}.` } : { status: "unclear", detail: "Lever replied without confirming the application." };
}
