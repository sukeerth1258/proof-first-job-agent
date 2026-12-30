import { countryName } from "@/lib/places";
import { notFound } from "@/server/errors";
import { route } from "@/server/http";
import { asDownload, renderLetter, renderResume } from "@/server/render/files";
import { exportAccount } from "@/server/services/account";
import { getInterview, toIcs } from "@/server/services/interviews";
import { getProfile } from "@/server/services/profile";
import { getLetter, getResume } from "@/server/services/studio";

export const GET = route<{ kind: string; id: string }>("export", async (req, { viewer, params: { kind, id } }) => {
  const q = new URL(req.url).searchParams, format = q.get("format") === "docx" ? "docx" : "pdf", inline = q.has("inline") && format === "pdf";
  const file = (name: string, type: string, body: string) => new Response(body, { headers: { "content-type": `${type}; charset=utf-8`, "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  if (kind === "resume") {
    const r = await getResume(viewer.userId, id);
    return asDownload(await renderResume(r.content, r.template, format), inline);
  }
  if (kind === "letter") {
    const [l, { profile: p }] = await Promise.all([getLetter(viewer.userId, id), getProfile(viewer.userId)]);
    return asDownload(await renderLetter(p.full_name, [p.contact_email, p.phone, [p.city, countryName(p.country)].filter(Boolean).join(", ")].filter(Boolean).join("  |  "), l.paragraphs, format), inline);
  }
  if (kind === "interview") {
    const { interview } = await getInterview(viewer.userId, id);
    if (!interview.scheduled_at) throw notFound("A date for that interview");
    return file("interview.ics", "text/calendar", toIcs(interview));
  }
  if (kind === "account" && id === "me") return file("proof-first-export.json", "application/json", JSON.stringify(await exportAccount(viewer.userId), null, 2));
  throw notFound("That file");
}, { limit: [40, 60] });
