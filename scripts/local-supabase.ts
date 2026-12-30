/**
 * A stand-in for a Supabase project, for development and tests on this computer
 * when Docker (and so `supabase start`) isn't available. It runs a real PostgreSQL
 * server and answers the few Auth and Storage calls this app makes. It is NOT
 * Supabase: a flow that works here still has to be tried on a real project.
 *
 *   npm run local            keeps its data in .local/
 *   npm run local -- --fresh starts empty
 */
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import postgres from "postgres";
import { migrate } from "./migrate";

if (process.env.NODE_ENV === "production") throw new Error("The local stand-in must never run in production.");
const DIR = path.resolve(process.env.LOCAL_DIR ?? ".local"), PG_PORT = Number(process.env.LOCAL_PG_PORT ?? 54329), API_PORT = Number(process.env.LOCAL_API_PORT ?? 54321), APP_URL = process.env.APP_URL ?? "http://localhost:3000";
const PUBLISHABLE = "sb_publishable_local", SECRET = "sb_secret_local", JWT_SECRET = "local-jwt-secret-that-is-not-a-real-secret";
const adminUrl = (db: string) => `postgres://supabase_admin:local@127.0.0.1:${PG_PORT}/${db}`;
export const DATABASE_URL = `postgres://postgres:local@127.0.0.1:${PG_PORT}/postgres`;

if (process.argv.includes("--fresh")) rmSync(DIR, { recursive: true, force: true });
mkdirSync(path.join(DIR, "files"), { recursive: true });
const pg = new EmbeddedPostgres({ databaseDir: path.join(DIR, "pg"), user: "supabase_admin", password: "local", port: PG_PORT, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog: () => {}, onError: (e) => { if (/FATAL|PANIC/.test(String(e))) console.error(String(e).trim()); } });
const first = !existsSync(path.join(DIR, "pg", "PG_VERSION"));
if (first) await pg.initialise();
await pg.start();

// The same shape of permissions as a hosted project: migrations run as "postgres", which is not a superuser.
if (first) {
  const root = postgres(adminUrl("template1"), { max: 1, onnotice: () => {} });
  await root.unsafe(`create role postgres login createdb createrole replication bypassrls password 'local'`);
  if (!(await root`select 1 from pg_database where datname = 'postgres'`).length) await root.unsafe("create database postgres");
  await root.end();
}
const db = postgres(adminUrl("postgres"), { max: 4, onnotice: () => {} });
if (first) await db.unsafe(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant anon, authenticated, service_role to postgres;
  alter database postgres owner to postgres; alter schema public owner to postgres; grant all on schema public to postgres; grant usage on schema public to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, raw_user_meta_data jsonb not null default '{}', created_at timestamptz not null default now());
  create table auth.local_passwords (user_id uuid primary key references auth.users(id) on delete cascade, salt text not null, hash text not null);
  create table auth.local_sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, refresh_token text not null unique);
  create table auth.local_codes (code text primary key, user_id uuid not null references auth.users(id) on delete cascade, challenge text, redirect_to text);
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.local_objects (path text primary key, bucket text not null, mime text not null);
  grant usage on schema auth, storage to postgres; grant select, insert, update, delete, references, trigger on auth.users to postgres; grant all on storage.buckets to postgres;
`);
console.log(`Migrations applied: ${(await migrate(DATABASE_URL)).join(", ") || "none needed"}`);

/* ----------------------------------------------------------------- auth */

interface User { id: string; email: string; raw_user_meta_data: object; created_at: Date }
const b64 = (v: string | Buffer) => Buffer.from(v).toString("base64url");
const sign = (claims: object) => { const h = `${b64(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64(JSON.stringify(claims))}`; return `${h}.${createHmac("sha256", JWT_SECRET).update(h).digest("base64url")}`; };
function verify(token: string | undefined): { sub: string; session_id: string } | null {
  const [h, p, s] = (token ?? "").split(".");
  if (!h || !p || !s) return null;
  const want = createHmac("sha256", JWT_SECRET).update(`${h}.${p}`).digest(), got = Buffer.from(s, "base64url");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const c = JSON.parse(Buffer.from(p, "base64url").toString());
  return c.exp > Date.now() / 1000 ? c : null;
}
const view = (u: User) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: u.created_at, app_metadata: { provider: "email", providers: ["email"] }, user_metadata: u.raw_user_meta_data, identities: [], created_at: u.created_at, updated_at: u.created_at, is_anonymous: false });
async function session(u: User, replaces?: string) {
  const refresh_token = randomBytes(16).toString("hex"), iat = Math.floor(Date.now() / 1000), ttl = Number(process.env.LOCAL_JWT_TTL ?? 3600);
  const [s] = replaces ? await db`update auth.local_sessions set refresh_token = ${refresh_token} where refresh_token = ${replaces} returning id` : await db`insert into auth.local_sessions (user_id, refresh_token) values (${u.id}, ${refresh_token}) returning id`;
  return { access_token: sign({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", session_id: s!.id, iat, exp: iat + ttl }), token_type: "bearer", expires_in: ttl, expires_at: iat + ttl, refresh_token, user: view(u) };
}
const setPassword = async (id: string, password: string) => { const salt = randomBytes(16).toString("hex"); await db`insert into auth.local_passwords values (${id}, ${salt}, ${scryptSync(password, salt, 32).toString("hex")}) on conflict (user_id) do update set salt = excluded.salt, hash = excluded.hash`; };
class Refuse extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } }
const mailbox: { to: string; subject: string; link: string }[] = [];

async function auth(method: string, route: string, q: URLSearchParams, body: Record<string, never>, bearer?: string): Promise<{ status?: number; json?: unknown; location?: string }> {
  const me = async () => {
    const c = verify(bearer);
    const [u] = c ? await db<User[]>`select u.* from auth.users u join auth.local_sessions s on s.user_id = u.id where u.id = ${c.sub} and s.id = ${c.session_id}` : [];
    if (!u) throw new Refuse(403, "bad_jwt", "invalid JWT");
    return u;
  };
  const { email, password } = body as { email?: string; password?: string };
  if (method === "POST" && route === "/signup") {
    if ((password?.length ?? 0) < 6) throw new Refuse(422, "weak_password", "Password should be at least 6 characters.");
    const [u] = await db<User[]>`insert into auth.users (email, raw_user_meta_data) values (${email!.toLowerCase()}, ${db.json((body as { data?: never }).data ?? {})}) on conflict (email) do nothing returning *`;
    if (!u) throw new Refuse(422, "user_already_exists", "User already registered");
    await setPassword(u.id, password!);
    return { json: await session(u) };
  }
  if (method === "POST" && route === "/token") {
    const grant = q.get("grant_type");
    if (grant === "password") {
      const [u] = await db<(User & { salt: string; hash: string })[]>`select u.*, p.salt, p.hash from auth.users u join auth.local_passwords p on p.user_id = u.id where u.email = ${email!.toLowerCase()}`;
      if (!u || scryptSync(password ?? "", u.salt, 32).toString("hex") !== u.hash) throw new Refuse(400, "invalid_credentials", "Invalid login credentials");
      return { json: await session(u) };
    }
    if (grant === "refresh_token") {
      const old = (body as { refresh_token?: string }).refresh_token ?? "";
      const [u] = await db<User[]>`select u.* from auth.users u join auth.local_sessions s on s.user_id = u.id where s.refresh_token = ${old}`;
      if (!u) throw new Refuse(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
      return { json: await session(u, old) };
    }
    const { auth_code, code_verifier } = body as { auth_code?: string; code_verifier?: string };
    const [c] = await db<{ user_id: string; challenge: string | null }[]>`delete from auth.local_codes where code = ${auth_code ?? ""} returning *`;
    if (!c || (c.challenge && createHash("sha256").update(code_verifier ?? "").digest("base64url") !== c.challenge)) throw new Refuse(400, "bad_code_verifier", "code challenge does not match");
    return { json: await session((await db<User[]>`select * from auth.users where id = ${c.user_id}`)[0]!) };
  }
  if (method === "POST" && route === "/recover") {
    const [u] = await db<User[]>`select * from auth.users where email = ${email!.toLowerCase()}`;
    if (u) {
      const code = randomUUID(), to = q.get("redirect_to") ?? APP_URL;
      await db`insert into auth.local_codes values (${code}, ${u.id}, ${(body as { code_challenge?: string }).code_challenge ?? null}, ${to})`;
      mailbox.push({ to: u.email, subject: "Reset your password", link: `http://127.0.0.1:${API_PORT}/auth/v1/verify?token=${code}` });
      console.log(`Email for ${u.email}: ${mailbox.at(-1)!.link}`);
    }
    return { json: {} };
  }
  if (method === "GET" && route === "/verify") {
    const [c] = await db<{ code: string; redirect_to: string }[]>`select * from auth.local_codes where code = ${q.get("token") ?? ""}`;
    if (!c) throw new Refuse(403, "otp_expired", "Email link is invalid or has expired");
    const to = new URL(c.redirect_to); to.searchParams.set("code", c.code);
    return { status: 303, location: to.toString() };
  }
  if (method === "GET" && route === "/user") return { json: view(await me()) };
  if (method === "PUT" && route === "/user") { const u = await me(); if (password) await setPassword(u.id, password); return { json: view(u) }; }
  if (method === "POST" && route === "/logout") { const c = verify(bearer); const scope = q.get("scope") ?? "global"; if (c) await db`delete from auth.local_sessions where user_id = ${c.sub} and (${scope} = 'global' or (id = ${c.session_id}) = (${scope} = 'local'))`; return { status: 204 }; }
  if (method === "GET" && route === "/.well-known/jwks.json") return { json: { keys: [] } };
  if (["GET", "DELETE"].includes(method) && route.startsWith("/admin/users/")) {
    if (bearer !== SECRET) throw new Refuse(403, "not_admin", "User not allowed");
    if (method === "GET") {
      const [u] = await db<User[]>`select * from auth.users where id = ${route.split("/")[3]!}`;
      if (!u) throw new Refuse(404, "user_not_found", "User not found");
      return { json: view(u) };
    }
    await db`delete from auth.users where id = ${route.split("/")[3]!}`;
    return { json: {} };
  }
  throw new Refuse(404, "not_found", `The local stand-in doesn't answer ${method} ${route}`);
}

/* -------------------------------------------------------------- storage */

async function storage(method: string, route: string, body: Buffer, mime: string, key?: string): Promise<{ status?: number; json?: unknown; file?: Buffer; mime?: string }> {
  if (key !== SECRET) throw new Refuse(403, "Unauthorized", "new row violates row-level security policy");
  const [, , bucket = "", ...rest] = route.split("/").map(decodeURIComponent), name = rest.join("/"), full = `${bucket}/${name}`;
  const at = (p: string) => path.join(DIR, "files", createHash("sha256").update(p).digest("hex"));
  const [b] = await db<{ file_size_limit: string | null; allowed_mime_types: string[] | null }[]>`select * from storage.buckets where id = ${bucket}`;
  if (!b) throw new Refuse(404, "Bucket not found", "Bucket not found");
  if (method === "POST") {
    if (b.file_size_limit && body.length > Number(b.file_size_limit)) throw new Refuse(413, "Payload too large", "The object exceeded the maximum allowed size");
    if (b.allowed_mime_types && !b.allowed_mime_types.includes(mime)) throw new Refuse(415, "invalid_mime_type", `mime type ${mime} is not supported`);
    if (!(await db`insert into storage.local_objects values (${full}, ${bucket}, ${mime}) on conflict do nothing returning path`).length) throw new Refuse(409, "Duplicate", "The resource already exists");
    writeFileSync(at(full), body);
    return { json: { Id: randomUUID(), Key: full } };
  }
  if (method === "GET") {
    const [o] = await db<{ mime: string }[]>`select mime from storage.local_objects where path = ${full}`;
    if (!o) throw new Refuse(404, "not_found", "Object not found");
    return { file: readFileSync(at(full)), mime: o.mime };
  }
  const gone = (JSON.parse(body.toString()) as { prefixes: string[] }).prefixes.map((p) => `${bucket}/${p}`);
  for (const p of gone) { await db`delete from storage.local_objects where path = ${p}`; rmSync(at(p), { force: true }); }
  return { json: gone.map((name) => ({ name })) };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url!, `http://127.0.0.1:${API_PORT}`), chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks), bearer = req.headers.authorization?.replace(/^Bearer /, ""), key = String(req.headers.apikey ?? "");
  const send = (status: number, body?: unknown, headers: http.OutgoingHttpHeaders = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(body === undefined ? undefined : JSON.stringify(body)); };
  try {
    if (url.pathname === "/local/mail") return send(200, mailbox);
    if (url.pathname === "/local/ready") return send(200, { ok: true });
    if (url.pathname !== "/auth/v1/verify" && key !== PUBLISHABLE && key !== SECRET) throw new Refuse(401, "no_api_key", "No API key found in request");
    if (url.pathname.startsWith("/auth/v1/")) {
      const r = await auth(req.method!, url.pathname.slice(8), url.searchParams, raw.length ? JSON.parse(raw.toString()) : {}, bearer);
      return r.location ? send(r.status!, undefined, { location: r.location }) : send(r.status ?? 200, r.json);
    }
    if (url.pathname.startsWith("/storage/v1/")) {
      const r = await storage(req.method!, url.pathname.slice(11), raw, String(req.headers["content-type"] ?? "").split(";")[0]!, bearer);
      if (r.file) { res.writeHead(200, { "content-type": r.mime }); return res.end(r.file); }
      return send(r.status ?? 200, r.json);
    }
    throw new Refuse(404, "not_found", "Not found");
  } catch (e) {
    if (e instanceof Refuse) return send(e.status, { code: e.status, error_code: e.code, msg: e.message, statusCode: String(e.status), error: e.code, message: e.message });
    console.error(e);
    send(500, { msg: "The local stand-in failed", message: String(e) });
  }
});
await new Promise<void>((r) => server.listen(API_PORT, "127.0.0.1", r));

if (!process.env.LOCAL_DIR && !existsSync(".env.local")) {
  writeFileSync(".env.local", [
    "# Written by `npm run local`. Works only with the local stand-in on this computer.",
    `APP_URL=${APP_URL}`, `DATABASE_URL=${DATABASE_URL}`, `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:${API_PORT}`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${PUBLISHABLE}`, `SUPABASE_SECRET_KEY=${SECRET}`,
    `ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`, `CRON_SECRET=${randomBytes(24).toString("hex")}`, "", "# Add the services you have keys for. See ENVIRONMENT_SETUP.md.", "ANTHROPIC_API_KEY=", "HUNTER_API_KEY=", "GOOGLE_CLIENT_ID=", "GOOGLE_CLIENT_SECRET=", "",
  ].join("\n"));
  console.log("Wrote .env.local");
}
console.log(`Local stand-in for Supabase is ready at http://127.0.0.1:${API_PORT} (PostgreSQL on ${PG_PORT}). This is not Supabase.`);
let closing = false;
const close = async () => { if (closing) return; closing = true; server.close(); await db.end({ timeout: 2 }); await pg.stop(); process.exit(0); };
process.on("SIGINT", close); process.on("SIGTERM", close);
// Playwright and other parents stop us by closing our input.
if (process.env.LOCAL_STOP_WITH_STDIN) process.stdin.on("end", close).resume();
