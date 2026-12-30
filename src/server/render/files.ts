import "server-only";
import type { LetterContent, ResumeContent, Template } from "@/lib/documents";
import { letterDocx, resumeDocx } from "./docx";
import { letterPdf, resumePdf } from "./pdf";

export interface RenderedFile { filename: string; mime: string; bytes: Buffer }
const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
const file = (name: string, what: string, f: "pdf" | "docx") => `${name.normalize("NFKD").replace(/[^A-Za-z0-9 ]/g, "").trim().replace(/\s+/g, "-") || "Applicant"}-${what}.${f}`;
export async function renderResume(content: ResumeContent, template: Template, f: "pdf" | "docx"): Promise<RenderedFile> {
  return { filename: file(content.header.name, "Resume", f), mime: MIME[f], bytes: f === "pdf" ? await resumePdf(content, template) : await resumeDocx(content, template) };
}
export async function renderLetter(name: string, contact: string, p: LetterContent, f: "pdf" | "docx"): Promise<RenderedFile> {
  return { filename: file(name, "Cover-Letter", f), mime: MIME[f], bytes: f === "pdf" ? await letterPdf(name, contact, p) : await letterDocx(name, contact, p) };
}
/** Safe for a header even when a name has characters outside ASCII. */
export const asDownload = (f: RenderedFile, inline = false) => new Response(new Uint8Array(f.bytes), { headers: { "content-type": f.mime, "content-disposition": `${inline ? "inline" : "attachment"}; filename="${f.filename}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
