/** Only ever sends people to a page on this site. */
export function internalPath(p: string | null | undefined, fallback = "/dashboard"): string {
  if (!p || !p.startsWith("/") || p.startsWith("//") || /[\\\u0000-\u001f]/.test(p)) return fallback;
  try {
    const u = new URL(p, "https://internal.invalid");
    return u.origin === "https://internal.invalid" ? `${u.pathname}${u.search}${u.hash}` : fallback;
  } catch { return fallback; }
}
/** Pages anyone can open. Everything else needs a session. */
export const isPublicPath = (p: string) => p === "/" || /^\/(?:sign-in|sign-up|forgot-password|privacy|terms|suspended)$/.test(p) || /^\/(?:auth|p|u|api)\//.test(p);
