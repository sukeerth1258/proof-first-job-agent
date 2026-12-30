import { route } from "@/server/http";
import { startGmail } from "@/server/services/email";

export const GET = route("oauth:start", async (req, { viewer }) => Response.redirect(startGmail(viewer.userId, viewer.email, new URL(req.url).searchParams.get("next")), 303), { limit: [10, 600] });
