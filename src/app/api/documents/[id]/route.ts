import { route } from "@/server/http";
import { readDocument } from "@/server/services/documents";

export const GET = route<{ id: string }>("documents:read", async (req, { viewer, params }) => {
  const d = await readDocument(viewer.userId, params.id);
  // Only pictures are ever shown in the page. Everything else is a download, so an uploaded file can't run as part of the site.
  const inline = new URL(req.url).searchParams.has("inline") && /^image\/(png|jpeg|webp)$/.test(d.mime);
  const name = d.filename.replace(/[^\w. -]/g, "_");
  return new Response(d.bytes as Uint8Array<ArrayBuffer>, { headers: {
    "content-type": d.mime, "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(d.filename)}`,
    "x-content-type-options": "nosniff", "content-security-policy": "sandbox; default-src 'none'", "cache-control": "private, max-age=300",
  } });
}, { limit: [240, 60] });
