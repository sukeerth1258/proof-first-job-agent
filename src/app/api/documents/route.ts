import { AppError } from "@/server/errors";
import { ok, route } from "@/server/http";
import { kick } from "@/server/kick";
import { MAX_UPLOAD, uploadDocument } from "@/server/services/documents";

export const maxDuration = 300;
const tooBig = () => new AppError(413, "too_large", "That file is over 4 MB. Try a smaller one.");

export const POST = route("documents:upload", async (req, { viewer }) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD + 20_000) throw tooBig();
  const form = await req.formData().catch(() => { throw new AppError(400, "invalid_request", "That upload wasn't readable."); });
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError(400, "invalid_request", "Choose a file first.");
  if (file.size > MAX_UPLOAD) throw tooBig();
  const id = await uploadDocument(viewer.userId, String(form.get("kind") ?? "other"), file.name, new Uint8Array(await file.arrayBuffer()));
  kick("now");
  return ok({ id }, { status: 201 });
}, { limit: [20, 600] });
