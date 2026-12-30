import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { logError } from "@/server/ops";
import { finishGmail } from "@/server/services/email";

export const GET = route("oauth:callback", async (req, { viewer }) => {
  const q = new URL(req.url).searchParams;
  const back = (code: string, to?: string | null) => Response.redirect(new URL(to ? `${to}?gmail=${code}` : `/settings?gmail=${code}#gmail`, env().APP_URL), 303);
  if (q.get("error")) return back("declined");
  try {
    return back("connected", (await finishGmail(viewer.userId, q.get("code") ?? "", q.get("state") ?? "")).next);
  } catch (e) {
    if (e instanceof AppError) return back(e.code);
    await logError("oauth:callback", e, { userId: viewer.userId });
    return back("failed");
  }
}, { limit: [10, 600] });
