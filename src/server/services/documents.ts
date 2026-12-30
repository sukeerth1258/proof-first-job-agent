import "server-only";
import { strFromU8, unzipSync } from "fflate";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { z } from "zod";
import { quoteAppears } from "@/lib/guard";
import { CLAIM_KINDS, claimData, webUrl, type ClaimInput } from "@/lib/profile";
import { findSkills } from "@/lib/skills";
import { tidy } from "@/lib/text";
import { ask } from "../ai/client";
import { supabaseAdmin } from "../storage";
import { randomToken, sha256 } from "../crypto";
import { asUser, db } from "../db";
import { isConfigured } from "../env";
import { AppError, badRequest, notFound, ProviderError } from "../errors";
import { audit, notify, withCredit } from "../ops";
import { enqueue } from "../queue";
import { sql } from "../sql";
import { suggestClaim } from "./proof";

/** Vercel Functions accept request bodies up to 4.5 MB, so uploads stop a little short of that. */
export const MAX_UPLOAD = 4 * 1024 * 1024;
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const KINDS: Record<string, string[]> = {
  resume_upload: ["application/pdf", DOCX],
  evidence: ["application/pdf", DOCX, "image/png", "image/jpeg", "image/webp"],
  linkedin_export: ["application/zip"],
  image: ["image/png", "image/jpeg", "image/webp"],
};
export interface Doc { id: string; kind: string; filename: string; mime: string; size_bytes: number; extraction_status: "none" | "queued" | "running" | "done" | "failed"; extraction_error: string | null; created_at: string }

/** The type is read from the file's own bytes. Its name and declared type are ignored. */
export function sniff(b: Uint8Array): string | null {
  const at = (i: number, ...x: number[]) => x.every((v, k) => b[i + k] === v);
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (at(0, 0x50, 0x4b, 0x03, 0x04)) return Buffer.from(b).includes("word/document.xml") ? DOCX : "application/zip";
  return null;
}
const bucket = () => supabaseAdmin().storage.from("documents");

export async function uploadDocument(userId: string, kind: string, filename: string, bytes: Uint8Array): Promise<string> {
  const allowed = KINDS[kind];
  if (!allowed) throw badRequest("Unknown kind of document.");
  if (!bytes.length) throw badRequest("That file is empty.");
  if (bytes.length > MAX_UPLOAD) throw new AppError(413, "too_large", "Files can be up to 4 MB.");
  const mime = sniff(bytes);
  if (!mime || !allowed.includes(mime))
    throw new AppError(415, "wrong_type", kind === "resume_upload" ? "Upload your resume as a PDF or Word (.docx) file." : kind === "linkedin_export" ? "Upload the .zip file LinkedIn sent you." : "That file type isn't supported here.");
  const path = `${userId}/${randomToken(16)}`;
  const { error } = await bucket().upload(path, bytes, { contentType: mime, upsert: false });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  const reads = kind === "resume_upload" || kind === "linkedin_export";
  const name = filename.replace(/[\u0000-\u001f\u007f/\\]/g, "").slice(-200) || "document";
  const r = await asUser(userId, (t) => t.one<{ id: string }>(sql`insert into documents (user_id, kind, filename, mime, size_bytes, sha256, storage_path, extraction_status)
    values (${userId}, ${kind}, ${name}, ${mime}, ${bytes.length}, ${sha256(bytes)}, ${path}, ${reads ? "queued" : "none"}) returning id`));
  if (reads) await enqueue("extract_document", { documentId: r!.id }, { userId, key: `extract:${r!.id}`, priority: 10, maxAttempts: 3 });
  return r!.id;
}
export const listDocuments = (userId: string) =>
  asUser(userId, (t) => t.all<Doc>(sql`select id, kind, filename, mime, size_bytes, extraction_status, extraction_error, created_at from documents order by created_at desc`));

export async function readDocument(userId: string, id: string): Promise<{ filename: string; mime: string; bytes: Uint8Array }> {
  const d = await asUser(userId, (t) => t.one<{ filename: string; mime: string; storage_path: string }>(sql`select filename, mime, storage_path from documents where id = ${id}`));
  if (!d) throw notFound("That document");
  return { filename: d.filename, mime: d.mime, bytes: await fetchStored(d.storage_path) };
}
export async function fetchStored(path: string) {
  const { data, error } = await bucket().download(path);
  if (error || !data) throw new Error(`Storage download failed: ${error?.message ?? "no data"}`);
  return new Uint8Array(await data.arrayBuffer());
}
export async function deleteDocuments(userId: string, ids: string[]): Promise<number> {
  let n = 0;
  for (const id of ids) {
    const d = await asUser(userId, (t) => t.one<{ storage_path: string }>(sql`delete from documents where id = ${id} returning storage_path`));
    if (!d) continue;
    n++;
    const { error } = await bucket().remove([d.storage_path]);
    if (error) throw new Error(`Storage delete failed: ${error.message}`);
  }
  await audit("user", "document.deleted", { userId, detail: { ids } });
  return n;
}

/** RFC 4180 CSV, as LinkedIn writes it. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!, row = rows.at(-1)!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else if (c === '"') quoted = false; else row[row.length - 1] += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return body.map((r) => Object.fromEntries((head ?? []).map((h, i) => [h.trim().replace(/^\ufeff/, ""), (r[i] ?? "").trim()])));
}
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
export function month(s: string | undefined): string | undefined {
  const y = s?.match(/\b(19|20)\d{2}\b/)?.[0];
  if (!y) return undefined;
  const m = MONTHS.indexOf(s!.trim().slice(0, 3).toLowerCase());
  return m < 0 ? y : `${y}-${String(m + 1).padStart(2, "0")}`;
}
export function claimsFromLinkedin(zip: Uint8Array): ClaimInput[] {
  let total = 0;
  const wanted = /(^|\/)(Positions|Education|Skills|Certifications|Projects|Honors)\.csv$/i;
  const files = unzipSync(zip, { filter: (f) => wanted.test(f.name) && f.originalSize < 2_000_000 && (total += f.originalSize) < 8_000_000 });
  const table = (n: string) => {
    const k = Object.keys(files).find((f) => f.toLowerCase().endsWith(`${n}.csv`.toLowerCase()));
    return k ? parseCsv(strFromU8(files[k]!)) : [];
  };
  const out: ClaimInput[] = [];
  const add = (c: ClaimInput) => { if (c.title) out.push({ ...c, title: c.title.slice(0, 300), description: c.description.slice(0, 6000) }); };
  for (const r of table("Positions")) add({ kind: /intern/i.test(r.Title ?? "") ? "internship" : "experience", title: r.Title ?? "", description: tidy(r.Description ?? ""), data: { organisation: r["Company Name"], location: r.Location, start: month(r["Started On"]), end: month(r["Finished On"]), current: !r["Finished On"] } });
  for (const r of table("Education")) add({ kind: "education", title: r["Degree Name"] || r["School Name"] || "", description: tidy(r.Notes ?? ""), data: { organisation: r["School Name"], degree: r["Degree Name"], start: month(r["Start Date"]), end: month(r["End Date"]) } });
  for (const r of table("Skills")) add({ kind: "skill", title: r.Name ?? "", description: "", data: {} });
  for (const r of table("Certifications")) add({ kind: "certification", title: r.Name ?? "", description: "", data: { organisation: r.Authority, url: webUrl.safeParse(r.Url ?? "").data ?? undefined, start: month(r["Started On"]) } });
  for (const r of table("Projects")) add({ kind: "project", title: r.Title ?? "", description: tidy(r.Description ?? ""), data: { url: webUrl.safeParse(r.Url ?? "").data ?? undefined, start: month(r["Started On"]), end: month(r["Finished On"]) } });
  for (const r of table("Honors")) add({ kind: "achievement", title: r.Title ?? "", description: tidy(r.Description ?? ""), data: { start: month(r["Issued On"]) } });
  return out;
}

const resumeSchema = z.object({
  claims: z.array(z.object({
    kind: z.enum(CLAIM_KINDS), title: z.string(), organisation: z.string().nullable(), location: z.string().nullable(),
    start: z.string().nullable().describe("YYYY-MM or YYYY"), end: z.string().nullable().describe("YYYY-MM or YYYY, null if ongoing or not stated"), current: z.boolean(),
    grade: z.string().nullable(), description: z.string().describe("The bullet points, one per line, in the resume's own words"), technologies: z.array(z.string()),
    quote: z.string().describe("A short passage copied exactly from the resume that shows this"),
  })),
});

export async function extractDocument(documentId: string, lastAttempt: boolean) {
  const d = await db.one<{ user_id: string; kind: string; mime: string; storage_path: string; filename: string }>(sql`update documents set extraction_status = 'running' where id = ${documentId} returning user_id, kind, mime, storage_path, filename`);
  if (!d) return;
  const finish = async (added: number, found: number, note: string | null) => {
    await db.all(sql`update documents set extraction_status = 'done', extraction_error = ${note} where id = ${documentId}`);
    await notify(d.user_id, { kind: "document", title: added ? `${added} new claim${added === 1 ? "" : "s"} to review` : "Nothing new found", body: note ? `${d.filename}: ${note}` : added ? `We read ${d.filename}. Confirm what's right before it can be used.` : found ? `We read ${d.filename} and found ${found} item${found === 1 ? "" : "s"} you already have.` : `We read ${d.filename} and didn't find any work, study or skills it clearly states.`, href: "/proof", dedupeKey: `extract:${documentId}` });
  };
  try {
    const bytes = await fetchStored(d.storage_path);
    if (d.kind === "linkedin_export") {
      let claims: ClaimInput[];
      try { claims = claimsFromLinkedin(bytes); } catch { throw badRequest("That .zip file couldn't be opened."); }
      if (!claims.length) throw badRequest("We couldn't find LinkedIn's data files in that .zip. Ask LinkedIn for the full data archive.");
      let added = 0;
      for (const c of claims) if (await suggestClaim(d.user_id, { ...c, origin: "linkedin", documentId, confidence: 0.75 })) added++;
      return finish(added, claims.length, null);
    }
    let text: string;
    try {
      text = d.mime === "application/pdf"
        ? tidy((await extractText(await getDocumentProxy(bytes), { mergePages: false })).text.join("\n"))
        : tidy((await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value);
    } catch { throw badRequest("We couldn't read that file. It may be damaged or password-protected."); }
    if (text.length < 50) throw badRequest("There's no selectable text in that file. If it's a scan, export a text version and upload that.");
    await db.all(sql`update documents set extracted_text = ${text.slice(0, 200_000)} where id = ${documentId}`);

    let added = 0, found = 0, note: string | null = null;
    const skills = findSkills(text);
    if (isConfigured("anthropic")) {
      const r = await withCredit(d.user_id, "ai_documents", `extract:${documentId}`, "Reading a resume", ["document", documentId], () => ask({
        userId: d.user_id, task: "resume.extract", schema: resumeSchema,
        system: "You read resumes and list what they say as separate, checkable claims. You copy; you don't improve or infer.",
        untrusted: { Resume: text.slice(0, 40_000) },
        instruction: "List every job, internship, degree, project, certification, achievement and skill stated in the resume. Copy wording and figures exactly. Leave a field null when the resume doesn't give it. For each, include a quote copied exactly from the resume.",
      })).catch((e) => {
        // Without Claude the skills can still be picked out. Uploading the same file again wouldn't help.
        if (!(e instanceof ProviderError) || (e.retryable && !lastAttempt)) throw e;
        note = "Claude isn't available right now, so we only picked out skills. Add your jobs, education and projects yourself, or upload this again later.";
        return { claims: [] };
      });
      for (const c of r.claims) {
        // If the quote isn't in the file, the claim didn't come from it.
        if (!quoteAppears(c.quote, text)) continue;
        found++;
        const data = claimData.parse({ organisation: c.organisation ?? undefined, location: c.location ?? undefined, start: c.start, end: c.end, current: c.current, grade: c.grade ?? undefined, tech: c.technologies.filter((t) => quoteAppears(t, text)).slice(0, 30) });
        if (await suggestClaim(d.user_id, { kind: c.kind, title: c.title.slice(0, 300), description: tidy(c.description).slice(0, 6000), data, origin: "resume", documentId, quote: c.quote.slice(0, 500), confidence: 0.7 })) added++;
      }
    } else note = "Claude isn't connected, so we only picked out skills. Add your jobs, education and projects yourself.";
    for (const s of skills) { found++; if (await suggestClaim(d.user_id, { kind: "skill", title: s, description: "", data: {}, origin: "resume", documentId, confidence: 0.6 })) added++; }
    await finish(added, found, note);
  } catch (e) {
    const permanent = e instanceof AppError;
    if (permanent || lastAttempt)
      await db.all(sql`update documents set extraction_status = 'failed', extraction_error = ${permanent ? e.message : "We couldn't finish reading this file. Try uploading it again."} where id = ${documentId}`);
    throw e;
  }
}
