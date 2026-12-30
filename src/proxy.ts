import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath } from "@/lib/paths";

const dev = process.env.NODE_ENV === "development";
const turnstile = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? " https://challenges.cloudflare.com" : "";
const secure = process.env.APP_URL?.startsWith("https://");

/** Scripts run only with this request's nonce. Razorpay's checkout is the one outside service the browser talks to. */
const policy = (nonce: string) => [
  "default-src 'self'",
  `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://checkout.razorpay.com${turnstile}${dev ? " 'unsafe-eval'" : ""}`,
  `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com${dev ? " ws:" : ""}`,
  `frame-src https://api.razorpay.com https://checkout.razorpay.com${turnstile}`,
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ...(secure ? ["upgrade-insecure-requests"] : []),
].join("; ");

export async function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64"), csp = policy(nonce), headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  let res = NextResponse.next({ request: { headers } });

  const auth = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(list, extra) {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        headers.set("cookie", req.cookies.toString());
        res = NextResponse.next({ request: { headers } });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        Object.entries(extra ?? {}).forEach(([k, v]) => res.headers.set(k, v));
      },
    },
  }).auth;
  // Refreshes an expiring session. Pages and routes still check for themselves who is asking.
  const { data } = await auth.getClaims();
  const path = req.nextUrl.pathname;
  if (!data?.claims && !isPublicPath(path)) {
    const to = new URL("/sign-in", process.env.APP_URL);
    to.searchParams.set("next", path + req.nextUrl.search);
    const away = NextResponse.redirect(to, 303);
    res.cookies.getAll().forEach((c) => away.cookies.set(c));
    return away;
  }
  res.headers.set("content-security-policy", csp);
  return res;
}
export const config = {
  matcher: [{ source: "/((?!_next/static|_next/image|favicon|icon|api/cron|api/webhooks|api/ext|api/health|p/[^/]+/image).*)", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] }],
};
