import "server-only";
import { randomBytes } from "node:crypto";
import { env, missingCredentials } from "../env";
import { notConfigured, ProviderError } from "../errors";
import { api } from "../net/api";

// Sending is the only thing we ask for. We can't read anyone's mail.
export const SCOPES = ["openid", "email", "https://www.googleapis.com/auth/gmail.send"];
export const redirectUri = () => `${env().APP_URL.replace(/\/$/, "")}/api/oauth/google/callback`;
function need() { const m = missingCredentials("gmail"); if (m.length) throw notConfigured("Gmail", m); }

export function authUrl(state: string, challenge: string, hint?: string): string {
  need();
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({ client_id: env().GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", state, code_challenge: challenge, code_challenge_method: "S256", ...(hint ? { login_hint: hint } : {}) }).toString();
  return u.toString();
}
export interface Tokens { access_token: string; refresh_token?: string; expires_in: number; scope: string; id_token?: string }
const token = (form: Record<string, string>) => api<Tokens>("Google", "https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: env().GOOGLE_CLIENT_ID!, client_secret: env().GOOGLE_CLIENT_SECRET!, ...form }) }).then((r) => r.data);
export const exchange = (code: string, verifier: string) => { need(); return token({ code, code_verifier: verifier, grant_type: "authorization_code", redirect_uri: redirectUri() }); };
export const refresh = (t: string) => { need(); return token({ refresh_token: t, grant_type: "refresh_token" }); };
export const revoke = (t: string) => fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token: t }), signal: AbortSignal.timeout(10_000) }).then((r) => r.ok, () => false);
/** The token came straight from Google over TLS, so its payload can be read without checking the signature. */
export const accountEmail = (idToken: string | undefined): string | null => {
  try { const p = JSON.parse(Buffer.from(idToken!.split(".")[1]!, "base64url").toString()) as { email?: string; email_verified?: boolean }; return p.email_verified ? p.email!.toLowerCase() : null; } catch { return null; }
};

export interface Attachment { filename: string; mime: string; bytes: Uint8Array }
export interface Mail { from: { name: string; email: string }; to: { name: string | null; email: string }; subject: string; body: string; attachments: Attachment[]; unsubscribeUrl?: string }
const word = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
/** Header values are stripped of line breaks, so no field can add a header of its own. */
const line = (s: string) => s.replace(/[\r\n\u0000]+/g, " ").trim();
const mailbox = (name: string | null, email: string) => {
  if (!/^[^\s<>",;:@]+@[^\s<>",;:@]+$/.test(email)) throw new Error("Not an email address");
  const n = line(name ?? "");
  return n ? `${/^[\x20-\x7e]*$/.test(n) ? `"${n.replace(/["\\]/g, "")}"` : word(n)} <${email}>` : email;
};
const b64 = (b: Uint8Array | string) => Buffer.from(b as string).toString("base64").replace(/.{76}/g, "$&\r\n");
export function buildMime(m: Mail): string {
  const boundary = `pf_${randomBytes(12).toString("hex")}`;
  const head = [`From: ${mailbox(m.from.name, m.from.email)}`, `To: ${mailbox(m.to.name, m.to.email)}`, `Subject: ${word(line(m.subject))}`, "MIME-Version: 1.0"];
  if (m.unsubscribeUrl) head.push(`List-Unsubscribe: <${line(m.unsubscribeUrl)}>`);
  const text = ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(m.body.replace(/\r?\n/g, "\r\n"))];
  if (!m.attachments.length) return [...head, ...text].join("\r\n");
  const parts = m.attachments.map((a) => [`--${boundary}`, `Content-Type: ${a.mime}; name="${a.filename.replace(/[^\w.-]/g, "_")}"`, `Content-Disposition: attachment; filename="${a.filename.replace(/[^\w.-]/g, "_")}"`, "Content-Transfer-Encoding: base64", "", b64(a.bytes)].join("\r\n"));
  return [...head, `Content-Type: multipart/mixed; boundary="${boundary}"`, "", `--${boundary}`, ...text, ...parts, `--${boundary}--`, ""].join("\r\n");
}

export type SendOutcome = { ok: true; id: string; threadId: string } | { ok: false; /** Gmail definitely didn't take it */ certain: boolean; message: string };
export async function sendMail(accessToken: string, m: Mail): Promise<SendOutcome> {
  try {
    const { data } = await api<{ id?: string; threadId?: string }>("Gmail", "https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST", timeoutMs: 45_000, headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" }, body: JSON.stringify({ raw: Buffer.from(buildMime(m)).toString("base64url") }),
    });
    return data?.id ? { ok: true, id: data.id, threadId: data.threadId ?? data.id } : { ok: false, certain: false, message: "Gmail didn't return a message ID." };
  } catch (e) {
    // A 4xx is a refusal. A timeout or 5xx may still have been sent.
    const status = e instanceof ProviderError ? e.status : undefined;
    return { ok: false, certain: !!status && status >= 400 && status < 500, message: e instanceof Error ? e.message : "Gmail didn't respond." };
  }
}
