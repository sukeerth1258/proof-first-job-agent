import { headers } from "next/headers";
import Script from "next/script";

/** Cloudflare Turnstile. Appears only when a site key is set. */
export async function Captcha() {
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!key) return null;
  return <><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" nonce={(await headers()).get("x-nonce") ?? undefined} strategy="afterInteractive" /><div className="cf-turnstile" data-sitekey={key} data-theme="auto" /></>;
}
