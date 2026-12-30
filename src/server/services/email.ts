import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { claimText } from "@/lib/documents";
import { checkText, describe } from "@/lib/guard";
import { countryName } from "@/lib/places";
import { familyOf, relevance } from "@/lib/roles";
import { findSkills } from "@/lib/skills";
import { ask } from "../ai/client";
import { decrypt, emailHash, encrypt, hashJson, hmac, randomToken, safeEqual } from "../crypto";
import { asUser, db, transaction, type Tx } from "../db";
import { env, isConfigured } from "../env";
import { AppError, badRequest, conflict, notFound } from "../errors";
import { assertNotStopped, audit, charge, config, metered, notify, refund, withCredit } from "../ops";
import * as gmail from "../providers/gmail";
import { enqueue } from "../queue";
import { renderLetter, renderResume } from "../render/files";
import { array, json, sql } from "../sql";
import { getContact } from "./contacts";
import { getProfile, usableClaims } from "./profile";
import { getLetter, getResume, jobBrief } from "./studio";

/* ----------------------------------------------------------- connection */

const OAUTH_TTL = 600_000;
/** Where to go once Gmail is connected. Anything that isn't one of these pages is ignored. */
const RETURN_TO = /^\/(?:email|approvals|applications)(?:\/[0-9a-f-]{36})?$/;
/** State is signed, tied to the person who started, and carries the PKCE verifier encrypted. */
export function startGmail(userId: string, email: string, next?: string | null): string {
  const verifier = randomToken(48);
  const state = encrypt(JSON.stringify({ userId, verifier, at: Date.now(), ...(next && RETURN_TO.test(next) ? { next } : {}) }), "oauth-state");
  return gmail.authUrl(state, createHash("sha256").update(verifier).digest("base64url"), email);
}
export async function finishGmail(userId: string, code: string, state: string): Promise<{ account: string; next: string | null }> {
  let s: { userId: string; verifier: string; at: number; next?: string };
  try { s = JSON.parse(decrypt(state, "oauth-state")); } catch { throw new AppError(400, "gmail_expired", "That sign-in link isn't valid. Start again from Settings."); }
  if (s.userId !== userId || Date.now() - s.at > OAUTH_TTL) throw new AppError(400, "gmail_expired", "That sign-in took too long. Start again from Settings.");
  const t = await gmail.exchange(code, s.verifier);
  if (!t.scope.split(" ").includes(gmail.SCOPES[2]!)) throw new AppError(400, "gmail_scope", "Google didn't include permission to send email. Connect again and tick that box.");
  const account = gmail.accountEmail(t.id_token);
  if (!account || !t.refresh_token) throw new AppError(400, "gmail_incomplete", "Google didn't return everything we need. Try connecting again.");
  const ctx = `google:${userId}`;
  await db.all(sql`insert into oauth_connections (user_id, provider, account_email, scopes, access_token_enc, refresh_token_enc, expires_at) values (${userId}, 'google', ${account}, ${array(t.scope.split(" "))}, ${encrypt(t.access_token, ctx)}, ${encrypt(t.refresh_token, ctx)}, now() + make_interval(secs => ${t.expires_in - 60}::int))
    on conflict (user_id, provider) do update set account_email = excluded.account_email, scopes = excluded.scopes, access_token_enc = excluded.access_token_enc, refresh_token_enc = excluded.refresh_token_enc, expires_at = excluded.expires_at, status = 'active'`);
  await audit("user", "gmail.connected", { userId });
  return { account, next: s.next ?? null };
}
export async function gmailStatus(userId: string): Promise<{ configured: boolean; account: string | null; status: string | null }> {
  const c = await db.one<{ account_email: string; status: string }>(sql`select account_email, status from oauth_connections where user_id = ${userId} and provider = 'google'`);
  return { configured: isConfigured("gmail"), account: c?.account_email ?? null, status: c?.status ?? null };
}
export async function disconnectGmail(userId: string) {
  const c = await db.one<{ refresh_token_enc: string | null }>(sql`delete from oauth_connections where user_id = ${userId} and provider = 'google' returning refresh_token_enc`);
  if (c?.refresh_token_enc) await gmail.revoke(decrypt(c.refresh_token_enc, `google:${userId}`));
  await audit("user", "gmail.disconnected", { userId });
}
async function accessToken(userId: string): Promise<{ token: string; account: string }> {
  const c = await db.one<{ account_email: string; access_token_enc: string; refresh_token_enc: string | null; fresh: boolean; status: string }>(sql`select account_email, access_token_enc, refresh_token_enc, expires_at > now() as fresh, status from oauth_connections where user_id = ${userId} and provider = 'google'`);
  if (!c || c.status === "revoked") throw conflict("gmail_not_connected", "Connect your Gmail account in Settings before sending.");
  const ctx = `google:${userId}`;
  if (c.fresh) return { token: decrypt(c.access_token_enc, ctx), account: c.account_email };
  try {
    const t = await gmail.refresh(decrypt(c.refresh_token_enc!, ctx));
    await db.all(sql`update oauth_connections set access_token_enc = ${encrypt(t.access_token, ctx)}, expires_at = now() + make_interval(secs => ${t.expires_in - 60}::int), status = 'active' where user_id = ${userId} and provider = 'google'`);
    return { token: t.access_token, account: c.account_email };
  } catch (e) {
    if ((e as { status?: number }).status === 400 || (e as { status?: number }).status === 401) {
      await db.all(sql`update oauth_connections set status = 'revoked' where user_id = ${userId} and provider = 'google'`);
      throw conflict("gmail_not_connected", "Google has ended our access to your Gmail. Connect it again in Settings.");
    }
    throw e;
  }
}

/* --------------------------------------------------------------- drafts */

export interface Draft {
  id: string; kind: "outreach" | "follow_up"; job_id: string | null; application_id: string | null; contact_email_id: string | null; to_email: string; to_name: string | null; to_title: string | null; subject: string; body: string; claim_ids: string[]; attach_resume_id: string | null; attach_cover_letter_id: string | null;
  generator: "claude" | "manual"; status: "draft" | "approved" | "sending" | "sent" | "failed" | "unknown"; error: string | null; updated_at: string; job_title: string | null; company_name: string | null; email_status: string | null; email_origin: string | null; effective_at: string | null; reply_to_sent_id: string | null;
}
const DRAFT = sql`select d.id, d.kind, d.job_id, d.application_id, d.contact_email_id, d.to_email, d.to_name, d.to_title, d.subject, d.body, d.claim_ids, d.attach_resume_id, d.attach_cover_letter_id, d.generator, d.status, d.error, d.updated_at, d.reply_to_sent_id,
  j.title as job_title, j.company_name, e.status as email_status, e.origin as email_origin, (select a.effective_at from approvals a where a.subject_type = 'email' and a.subject_id = d.id and a.revoked_at is null) as effective_at
  from email_drafts d left join jobs j on j.id = d.job_id left join contact_emails e on e.id = d.contact_email_id`;
export const listDrafts = (userId: string) => asUser(userId, (t) => t.all<Draft>(sql`${DRAFT} where d.status <> 'sent' order by d.updated_at desc limit 200`));
export async function getDraft(userId: string, id: string): Promise<Draft> {
  const d = await asUser(userId, (t) => t.one<Draft>(sql`${DRAFT} where d.id = ${id}`));
  if (!d) throw notFound("That email");
  return d;
}
const optOutToken = (id: string) => `${id}.${hmac(`optout:${id}`, env().ENCRYPTION_KEY).slice(0, 32)}`;
export const footer = (id: string) => `\n\n--\nI wrote to you about one role. If you'd rather not hear from me, tell me here and I won't write again: ${env().APP_URL.replace(/\/$/, "")}/u/${optOutToken(id)}`;
/** What will actually be sent, footer included. Shown in the preview and stored with the approval. */
export const fullBody = (d: Pick<Draft, "id" | "body">) => d.body.trimEnd() + footer(d.id);

const emailOut = z.object({ subject: z.string(), body: z.string().describe("Plain text, without a greeting or sign-off"), claim_ids: z.array(z.string()) });
export async function draftEmail(userId: string, i: { contactEmailId: string; jobId?: string | null; applicationId?: string | null; useClaude: boolean }): Promise<string> {
  const e = await db.one<{ email: string; contact_id: string }>(sql`select email, contact_id from contact_emails where id = ${i.contactEmailId} and user_id = ${userId}`);
  if (!e) throw notFound("That address");
  const [contact, { profile }, claims, job] = await Promise.all([getContact(userId, e.contact_id), getProfile(userId), usableClaims(userId), i.jobId ? jobBrief(i.jobId) : null]);
  if (contact.blocked) throw conflict("do_not_contact", "This person is on the do-not-contact list.");
  const inbox = contact.title === "Shared hiring inbox";
  const hello = inbox ? `Hello ${contact.company_name} team,` : `Hello ${contact.full_name.replace(/^(Dr|Prof)\.?\s+/i, "").split(" ")[0]},`, bye = `\n\nKind regards,\n${profile.full_name}`;
  const family = familyOf(job?.title ?? contact.title ?? "");
  let subject: string, body: string, ids: string[] = [], generator: "claude" | "manual" = "manual";
  if (i.useClaude) {
    if (!claims.length) throw badRequest("Confirm some claims in your Proof Vault first.");
    const map = new Map(claims.map((c) => [c.id, { id: c.id, text: claimText(c) }])), advert = job ? `${job.title} at ${job.company_name}\n\n${job.description.slice(0, 8000)}` : `General interest in ${contact.company_name}`;
    const facts = await db.one<{ description: string | null }>(sql`select description from companies where id = ${contact.company_id}`);
    const out = await withCredit(userId, "ai_documents", `email:${randomToken(12)}`, `Email to ${contact.full_name}`, ["contact", contact.id], async () => {
      const r = await ask({
        userId, task: "email.write", schema: emailOut, system: "You write short emails from a job applicant to someone involved in hiring. They read as one person writing to another.",
        trusted: { Applicant: profile.full_name, "Confirmed claims": claims.map((c) => ({ id: c.id, kind: c.kind, text: claimText(c) })), "Why this person": relevance(contact.title, family)?.reason ?? "They may know who is hiring." },
        untrusted: { Recipient: inbox ? "A shared hiring inbox" : `${contact.full_name}, ${contact.title ?? "role unknown"}, ${contact.company_name}`, "Job advert": advert, ...(facts?.description ? { "About the company": facts.description } : {}) },
        instruction: "Write under 130 words. Say what the applicant is applying for, give one or two of their own results that matter to this reader's job, and end with one small, easy request. Don't claim to know the reader, to have used the product, or to have followed the company. Don't say how the address was found. Subject under 60 characters, specific. List the claims used in claim_ids.",
      });
      const bad = checkText(`${r.subject}\n${r.body}`, r.claim_ids, map, `${advert}\n${facts?.description ?? ""}`, { requireClaim: true })[0];
      if (bad) throw new AppError(422, "unsupported", `The draft said something your claims don't support (${describe(bad)}), so we threw it away and returned your credit. Try again, or write it yourself.`);
      return r;
    });
    subject = out.subject.replace(/[\r\n]+/g, " ").slice(0, 200); body = `${hello}\n\n${out.body.trim()}${bye}`; ids = out.claim_ids; generator = "claude";
  } else {
    const want = job ? findSkills(`${job.title}\n${job.description}`) : [];
    const best = [...claims].filter((c) => c.kind === "experience" || c.kind === "project" || c.kind === "internship").sort((a, b) => findSkills(claimText(b)).filter((s) => want.includes(s)).length - findSkills(claimText(a)).filter((s) => want.includes(s)).length)[0];
    subject = job ? `${job.title} application` : `Working at ${contact.company_name}`;
    body = [hello, "", job ? `I'm applying for the ${job.title} role at ${contact.company_name}.` : `I'd like to work at ${contact.company_name}.`, ...(best ? ["", best.data.organisation ? `I worked as ${best.title} at ${best.data.organisation}.` : `One of my projects is ${best.title}.`, ...(best.description ? [best.description.split("\n")[0]!] : [])] : []), "", inbox ? "Could you pass this to the person hiring for it?" : "If you're not the right person, could you point me to who is?"].join("\n") + bye;
    if (best) ids = [best.id];
  }
  const r = await asUser(userId, (t) => t.one<{ id: string }>(sql`insert into email_drafts (user_id, job_id, application_id, contact_email_id, to_email, to_name, to_title, subject, body, claim_ids, generator)
    values (${userId}, ${i.jobId ?? null}, ${i.applicationId ?? null}, ${i.contactEmailId}, ${e.email}, ${inbox ? null : contact.full_name}, ${contact.title}, ${subject}, ${body}, ${array(ids, "uuid")}, ${generator}) returning id`));
  return r!.id;
}
async function unapprove(t: Tx, userId: string, id: string) {
  const d = await t.one<{ status: string }>(sql`select status from email_drafts where id = ${id} and user_id = ${userId} for update`);
  if (!d) throw notFound("That email");
  if (["sending", "sent", "unknown"].includes(d.status)) throw conflict("already_sent", "This email has already gone out, so it can't be changed.");
  await t.all(sql`update approvals set revoked_at = now() where user_id = ${userId} and subject_type = 'email' and subject_id = ${id} and revoked_at is null`);
  await t.all(sql`update email_drafts set status = 'draft', error = null where id = ${id}`);
}
export async function saveDraft(userId: string, id: string, v: { subject: string; body: string; attachResumeId: string | null; attachLetterId: string | null }) {
  await transaction((t) => unapprove(t, userId, id));
  await asUser(userId, (t) => t.all(sql`update email_drafts set subject = ${v.subject.replace(/[\r\n]+/g, " ")}, body = ${v.body}, attach_resume_id = ${v.attachResumeId}, attach_cover_letter_id = ${v.attachLetterId} where id = ${id}`));
}
export async function deleteDrafts(userId: string, ids: string[]) {
  for (const id of ids) await transaction((t) => unapprove(t, userId, id));
  // Throwing away a follow-up's draft puts its reminder back.
  await db.all(sql`update follow_ups set status = 'scheduled', draft_id = null where user_id = ${userId} and status = 'drafted' and draft_id = any(${array(ids, "uuid")})`);
  return (await db.all(sql`delete from email_drafts d where user_id = ${userId} and id = any(${array(ids, "uuid")}) and not exists (select 1 from sent_emails s where s.draft_id = d.id) returning id`)).length;
}

/* -------------------------------------------------------------- sending */

export interface EmailReview {
  draft: Draft; preview: { from: string | null; to: string; subject: string; body: string; attachments: string[] };
  /** Whether emails can leave: "connect" needs the person, "off" needs whoever runs the site. */
  gmail: "ready" | "connect" | "off"; blockers: string[]; cautions: string[]; hash: string; sentToday: number; dailyLimit: number;
}
const DAY = sql`created_at > now() - interval '24 hours'`;
export async function reviewEmail(userId: string, id: string): Promise<EmailReview> {
  const d = await getDraft(userId, id);
  const [g, { preferences, profile }, claims, resume, letter, sent, dup, blocked, job, answered] = await Promise.all([
    gmailStatus(userId), getProfile(userId), usableClaims(userId), d.attach_resume_id ? getResume(userId, d.attach_resume_id) : null, d.attach_cover_letter_id ? getLetter(userId, d.attach_cover_letter_id) : null,
    db.one<{ n: number }>(sql`select count(*)::int as n from sent_emails where user_id = ${userId} and status in ('sending','sent','unknown') and ${DAY}`),
    db.one(sql`select 1 from sent_emails where user_id = ${userId} and to_email = ${d.to_email} and kind = ${d.kind} and job_id is not distinct from ${d.job_id}::uuid and status in ('sending','sent','unknown') and draft_id <> ${id}`),
    db.one(sql`select 1 from do_not_contact where email_hash = ${emailHash(d.to_email)} and (user_id is null or user_id = ${userId})`), d.job_id ? jobBrief(d.job_id) : null,
    d.reply_to_sent_id ? db.one(sql`select 1 from sent_emails where id = ${d.reply_to_sent_id} and user_id = ${userId} and replied_at is not null`) : null,
  ]);
  const blockers: string[] = [], cautions: string[] = [];
  if (!g.configured) blockers.push("Gmail isn't set up on this server yet.");
  else if (!g.account || g.status === "revoked") blockers.push("Connect your Gmail account in Settings.");
  if (blocked) blockers.push("This address is on the do-not-contact list.");
  if (dup) blockers.push(d.kind === "follow_up" ? "You've already sent this person a follow-up for this job." : "You've already written to this person about this job.");
  if (d.email_status === "invalid") blockers.push("This address doesn't exist, according to the last check.");
  if (d.email_origin === "inferred" && d.email_status === "unverified") blockers.push("This address is only a guess. Verify it before sending.");
  if (!d.subject.trim() || !d.body.trim()) blockers.push("Add a subject and a message.");
  if (sent!.n >= preferences.daily_email_limit) blockers.push(`You've reached your limit of ${preferences.daily_email_limit} emails in 24 hours.`);
  if (["sending", "sent", "unknown"].includes(d.status)) blockers.push(d.status === "unknown" ? "We don't know whether this went out. Check your Gmail Sent folder." : "This has already been sent.");
  if (answered) cautions.push("You've recorded a reply from this person since you started this.");
  if (d.email_status === "accept_all") cautions.push("This company's mail server accepts every address, so nobody can confirm this one exists.");
  if (d.email_status === "unknown" || (d.email_status === "unverified" && d.email_origin !== "inferred")) cautions.push("This address hasn't been confirmed. It may bounce.");
  // Every claim counts here, because a person may write about anything they've confirmed.
  const map = new Map(claims.map((c) => [c.id, { id: c.id, text: claimText(c) }]));
  for (const v of checkText(d.body, [...map.keys()], map, `${job ? `${job.title}\n${job.description}` : ""}\n${d.subject}`)) cautions.push(`Check this before you send: ${describe(v)}.`);
  const contact = [profile.contact_email, profile.phone, [profile.city, countryName(profile.country)].filter(Boolean).join(", ")].filter(Boolean).join("  |  ");
  const preview = { from: g.account, to: d.to_name ? `${d.to_name} <${d.to_email}>` : d.to_email, subject: d.subject, body: fullBody(d), attachments: [resume && `${resume.title}, version ${resume.version} (PDF)`, letter && `${letter.title}, version ${letter.version} (PDF)`].filter((x): x is string => !!x) };
  // Once it has gone, what matters is what was approved then, not what the documents say today.
  const gone = ["sending", "sent", "unknown"].includes(d.status) ? await db.one<{ snapshot: Partial<typeof preview> }>(sql`select a.snapshot from sent_emails s join approvals a on a.id = s.approval_id where s.draft_id = ${id} and s.user_id = ${userId}`) : null;
  return { draft: d, preview: { ...preview, ...gone?.snapshot }, gmail: !g.configured ? "off" : !g.account || g.status === "revoked" ? "connect" : "ready", blockers, cautions, sentToday: sent!.n, dailyLimit: preferences.daily_email_limit, hash: hashJson({ ...preview, contact, resume: resume?.content, template: resume?.template, letter: letter?.paragraphs }) };
}
export async function approveEmail(userId: string, id: string, hash: string): Promise<{ undoUntil: string }> {
  await assertNotStopped(userId);
  const r = await reviewEmail(userId, id);
  if (r.blockers.length) throw badRequest(r.blockers.join(" "));
  if (r.hash !== hash) throw conflict("changed", "Something changed since you opened this. Check it again before sending.");
  const seconds = await config("approval_undo_seconds", 10);
  return transaction(async (t) => {
    await unapprove(t, userId, id);
    const a = await t.one<{ id: string; effective_at: string }>(sql`insert into approvals (user_id, subject_type, subject_id, decision, snapshot, snapshot_hash, effective_at) values (${userId}, 'email', ${id}, 'approved', ${json(r.preview)}, ${r.hash}, now() + make_interval(secs => ${seconds}::int)) returning id, effective_at`);
    await t.all(sql`update email_drafts set status = 'approved' where id = ${id}`);
    await enqueue("send_email", { draftId: id, approvalId: a!.id }, { userId, key: `send:${a!.id}`, delaySeconds: seconds, priority: 1, maxAttempts: 5 }, t);
    await audit("user", "email.approved", { userId, subject: ["email_draft", id], detail: { hash: r.hash } }, t);
    return { undoUntil: a!.effective_at };
  });
}
export async function undoEmail(userId: string, id: string) {
  await transaction(async (t) => { await unapprove(t, userId, id); await audit("user", "email.approval_undone", { userId, subject: ["email_draft", id] }, t); });
}

/** Runs once the undo window has passed. Safe to run again: the sent_emails row decides who gets to call Gmail. */
export async function sendApproved(draftId: string, approvalId: string, lastAttempt: boolean) {
  const a = await db.one<{ user_id: string; snapshot_hash: string; status: string }>(sql`select a.user_id, a.snapshot_hash, d.status from approvals a join email_drafts d on d.id = a.subject_id where a.id = ${approvalId} and a.subject_id = ${draftId} and a.revoked_at is null and a.effective_at <= now()`);
  if (!a || a.status !== "approved") return;
  const userId = a.user_id, creditKey = `send:${approvalId}`;
  const fail = async (message: string) => {
    await transaction(async (t) => { await t.all(sql`update approvals set revoked_at = now() where id = ${approvalId}`); await t.all(sql`update email_drafts set status = 'failed', error = ${message} where id = ${draftId}`); await t.all(sql`update sent_emails set status = 'failed', error = ${message} where draft_id = ${draftId} and status = 'sending'`); });
    await refund(userId, creditKey, "The email wasn't sent");
    await notify(userId, { kind: "email", title: "An email wasn't sent", body: message, href: `/email/${draftId}` });
  };
  let r: EmailReview, auth: Awaited<ReturnType<typeof accessToken>>;
  const attachments: gmail.Attachment[] = [];
  try {
    await assertNotStopped(userId);
    r = await reviewEmail(userId, draftId);
    if (r.hash !== a.snapshot_hash) return await fail("It changed after you approved it, so we didn't send it. Review it again.");
    if (r.blockers.length) return await fail(r.blockers.join(" "));
    auth = await accessToken(userId);
    const { profile } = await getProfile(userId);
    if (r.draft.attach_resume_id) { const x = await getResume(userId, r.draft.attach_resume_id); attachments.push(await renderResume(x.content, x.template, "pdf")); }
    if (r.draft.attach_cover_letter_id) { const x = await getLetter(userId, r.draft.attach_cover_letter_id); attachments.push(await renderLetter(profile.full_name, [profile.contact_email, profile.phone].filter(Boolean).join("  |  "), x.paragraphs, "pdf")); }
  } catch (e) {
    // Nothing has been sent at this point, so trying again is safe.
    if (e instanceof AppError || lastAttempt) return await fail(e instanceof AppError ? e.message : "We couldn't prepare it in time. Approve it again to retry.");
    throw e;
  }
  const d = r.draft;
  const claimed = await transaction(async (t) => {
    // Undo may have landed since we looked; lock the draft and look again.
    if ((await t.one<{ status: string }>(sql`select status from email_drafts where id = ${draftId} for update`))?.status !== "approved") return null;
    if (!(await t.one(sql`select 1 from approvals where id = ${approvalId} and revoked_at is null`))) return null;
    await charge(userId, "emails", creditKey, `Email to ${d.to_name ?? d.to_email}`, ["email_draft", draftId], t);
    await t.all(sql`delete from sent_emails where draft_id = ${draftId} and status = 'failed'`);
    const s = await t.one<{ id: string }>(sql`insert into sent_emails (user_id, draft_id, approval_id, kind, job_id, application_id, to_email, to_name, subject, body, status) values (${userId}, ${draftId}, ${approvalId}, ${d.kind}, ${d.job_id}, ${d.application_id}, ${d.to_email}, ${d.to_name}, ${d.subject}, ${r.preview.body}, 'sending') returning id`);
    await t.all(sql`update email_drafts set status = 'sending' where id = ${draftId}`);
    return s!.id;
  }).catch(async (e) => {
    if (e instanceof AppError) { await fail(e.message); return null; }
    if ((e as { code?: string }).code === "23505") { await fail("You've already written to this person about this job."); return null; }
    throw e;
  });
  if (!claimed) return;
  const { profile } = await getProfile(userId);
  // From here on there is exactly one attempt. An unclear result is left for a person to settle.
  const out = await metered({ userId, provider: "gmail", operation: "send" }, async () => ({ value: await gmail.sendMail(auth.token, { from: { name: profile.full_name, email: auth.account }, to: { name: d.to_name, email: d.to_email }, subject: d.subject, body: r.preview.body, attachments, unsubscribeUrl: `${env().APP_URL.replace(/\/$/, "")}/u/${optOutToken(draftId)}` }) }))
    .catch((e): gmail.SendOutcome => ({ ok: false, certain: e instanceof AppError, message: e instanceof Error ? e.message : "Unknown error" }));
  if (!out.ok && out.certain) return fail(out.message);
  if (!out.ok) {
    await transaction(async (t) => { await t.all(sql`update sent_emails set status = 'unknown', error = ${out.message} where id = ${claimed}`); await t.all(sql`update email_drafts set status = 'unknown', error = ${out.message} where id = ${draftId}`); });
    return notify(userId, { kind: "email", title: "Check whether an email went out", body: `Gmail didn't confirm your email to ${d.to_name ?? d.to_email}. Look in your Sent folder, then tell us.`, href: `/email/${draftId}` });
  }
  await markSent(userId, claimed, out.id, out.threadId);
}
async function markSent(userId: string, sentId: string, messageId: string, threadId: string | null) {
  const days = await config("follow_up_days", 7);
  await transaction(async (t) => {
    const s = await t.one<{ draft_id: string; application_id: string | null; kind: string; to_name: string | null; to_email: string }>(sql`update sent_emails set status = 'sent', gmail_message_id = ${messageId}, gmail_thread_id = ${threadId}, sent_at = now(), error = null where id = ${sentId} and user_id = ${userId} returning draft_id, application_id, kind, to_name, to_email`);
    if (!s) throw notFound("That email");
    await t.all(sql`update email_drafts set status = 'sent', error = null where id = ${s.draft_id}`);
    if (s.application_id) await t.all(sql`insert into application_events (user_id, application_id, type, body) values (${userId}, ${s.application_id}, 'email', ${`${s.kind === "follow_up" ? "Follow-up" : "Email"} sent to ${s.to_name ?? s.to_email}`})`);
    if (s.kind === "outreach") await t.all(sql`insert into follow_ups (user_id, sent_email_id, application_id, due_at) values (${userId}, ${sentId}, ${s.application_id}, now() + make_interval(days => ${days}::int)) on conflict (sent_email_id) do nothing`);
    else await t.all(sql`update follow_ups set status = 'sent' where user_id = ${userId} and draft_id = ${s.draft_id}`);
    await audit("system", "email.sent", { userId, subject: ["sent_email", sentId], detail: { messageId } }, t);
    await notify(userId, { kind: "email", title: `Email sent to ${s.to_name ?? s.to_email}`, href: "/email", dedupeKey: `sent:${sentId}` }, t);
  });
}
/** The person looked in their Sent folder and tells us what they found. */
export async function settleUnknown(userId: string, draftId: string, wasSent: boolean) {
  const s = await db.one<{ id: string; approval_id: string }>(sql`select id, approval_id from sent_emails where draft_id = ${draftId} and user_id = ${userId} and status = 'unknown'`);
  if (!s) throw notFound("That email");
  if (wasSent) return markSent(userId, s.id, "confirmed-by-user", null);
  await transaction(async (t) => { await t.all(sql`update sent_emails set status = 'failed', error = 'Not in the Sent folder' where id = ${s.id}`); await t.all(sql`update approvals set revoked_at = now() where id = ${s.approval_id}`); await t.all(sql`update email_drafts set status = 'draft', error = null where id = ${draftId}`); });
  await refund(userId, `send:${s.approval_id}`, "The email wasn't sent");
}

/* ----------------------------------------------- history and follow-ups */

export interface Sent { id: string; draft_id: string; kind: string; to_email: string; to_name: string | null; subject: string; body: string; status: string; gmail_message_id: string | null; sent_at: string | null; replied_at: string | null; created_at: string; job_title: string | null; company_name: string | null; error: string | null }
export const listSent = (userId: string) => asUser(userId, (t) => t.all<Sent>(sql`select s.id, s.draft_id, s.kind, s.to_email, s.to_name, s.subject, s.body, s.status, s.gmail_message_id, s.sent_at, s.replied_at, s.created_at, s.error, j.title as job_title, j.company_name from sent_emails s left join jobs j on j.id = s.job_id order by s.created_at desc limit 200`));
export async function markReplied(userId: string, sentId: string) {
  await transaction(async (t) => {
    const s = await t.one<{ application_id: string | null; to_name: string | null; to_email: string }>(sql`update sent_emails set replied_at = coalesce(replied_at, now()) where id = ${sentId} and user_id = ${userId} and status = 'sent' returning application_id, to_name, to_email`);
    if (!s) throw notFound("That email");
    await t.all(sql`update follow_ups set status = 'cancelled' where sent_email_id = ${sentId} and status in ('scheduled','due','drafted')`);
    if (s.application_id) await t.all(sql`insert into application_events (user_id, application_id, type, body) values (${userId}, ${s.application_id}, 'email', ${`${s.to_name ?? s.to_email} replied`})`);
  });
}
export interface FollowUp { id: string; sent_email_id: string; due_at: string; status: "scheduled" | "due" | "drafted" | "sent" | "cancelled"; draft_id: string | null; to_name: string | null; to_email: string; subject: string; sent_at: string; job_title: string | null; company_name: string | null }
export const listFollowUps = (userId: string) => asUser(userId, (t) => t.all<FollowUp>(sql`select f.id, f.sent_email_id, f.due_at, case when f.status = 'scheduled' and f.due_at <= now() then 'due' else f.status end as status, f.draft_id, s.to_name, s.to_email, s.subject, s.sent_at, j.title as job_title, j.company_name
  from follow_ups f join sent_emails s on s.id = f.sent_email_id left join jobs j on j.id = s.job_id order by f.status in ('sent','cancelled'), f.due_at limit 200`));
export async function moveFollowUp(userId: string, id: string, v: { dueAt?: string; cancel?: boolean }) {
  const r = await asUser(userId, (t) => t.one(v.cancel ? sql`update follow_ups set status = 'cancelled' where id = ${id} and status <> 'sent' returning id` : sql`update follow_ups set due_at = ${v.dueAt}, status = 'scheduled', reminded_at = null where id = ${id} and status in ('scheduled','due','cancelled') returning id`));
  if (!r) throw notFound("That follow-up");
}
export async function draftFollowUp(userId: string, id: string): Promise<string> {
  const f = (await listFollowUps(userId)).find((x) => x.id === id);
  if (!f) throw notFound("That follow-up");
  if (f.draft_id) return f.draft_id;
  if (f.status === "sent" || f.status === "cancelled") throw conflict("done", "That follow-up is already closed.");
  const { profile } = await getProfile(userId);
  const s = (await db.one<{ contact_email_id: string | null; job_id: string | null; application_id: string | null; to_title: string | null }>(sql`select d.contact_email_id, d.job_id, d.application_id, d.to_title from sent_emails s join email_drafts d on d.id = s.draft_id where s.id = ${f.sent_email_id}`))!;
  const date = new Date(f.sent_at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  const body = `Hello${f.to_name ? ` ${f.to_name.split(" ")[0]}` : ""},\n\nI wrote on ${date} about ${f.job_title ? `the ${f.job_title} role` : "working with you"} and wanted to check whether it reached the right person.\n\nI'm still interested. If someone else is handling this, I'd be glad to write to them instead.\n\nKind regards,\n${profile.full_name}`;
  return asUser(userId, async (t) => {
    const d = await t.one<{ id: string }>(sql`insert into email_drafts (user_id, kind, job_id, application_id, contact_email_id, reply_to_sent_id, to_email, to_name, to_title, subject, body) values (${userId}, 'follow_up', ${s.job_id}, ${s.application_id}, ${s.contact_email_id}, ${f.sent_email_id}, ${f.to_email}, ${f.to_name}, ${s.to_title}, ${`Re: ${f.subject}`.slice(0, 300)}, ${body}) returning id`);
    await t.all(sql`update follow_ups set draft_id = ${d!.id}, status = 'drafted' where id = ${id}`);
    return d!.id;
  });
}
export async function remindFollowUps() {
  const due = await db.all<{ id: string; user_id: string; to_name: string | null; to_email: string }>(sql`update follow_ups f set status = 'due', reminded_at = now() from sent_emails s where s.id = f.sent_email_id and f.status = 'scheduled' and f.due_at <= now() and s.replied_at is null returning f.id, f.user_id, s.to_name, s.to_email`);
  for (const f of due) await notify(f.user_id, { kind: "follow_up", title: `Time to follow up with ${f.to_name ?? f.to_email}`, body: "Nothing is sent until you approve it.", href: "/follow-ups", dedupeKey: `follow:${f.id}` });
}
/** Anyone who gets an email can stop all further mail from this platform. */
export function readOptOut(token: string): string | null {
  const [id, sig] = token.split(".");
  return id && sig && /^[0-9a-f-]{36}$/.test(id) && safeEqual(token, optOutToken(id)) ? id : null;
}
export async function optOut(token: string) {
  const id = readOptOut(token);
  const d = id ? await db.one<{ to_email: string }>(sql`select to_email from email_drafts where id = ${id}`) : null;
  if (!d) throw notFound("That link");
  await db.all(sql`insert into do_not_contact (user_id, email_hash, reason) values (null, ${emailHash(d.to_email)}, 'Asked us to stop') on conflict (user_id, email_hash) do nothing`);
  await audit("system", "contact.opted_out", { subject: ["email_draft", id!] });
}
