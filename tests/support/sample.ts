import { db, transaction } from "@/server/db";
import { notify } from "@/server/ops";
import { array, json, sql } from "@/server/sql";
import type { JobDraft } from "@/lib/jobs";
import { familyOf, relevance } from "@/lib/roles";
import type { Reason } from "@/lib/verification";
import { approveApplication, getPack, moveSubmission, reportOutcome, updateStatus, addNote } from "@/server/services/applications";
import { draftEmail, fullBody, getDraft, reviewEmail } from "@/server/services/email";
import { practise, prepare, saveInterview, startInterview } from "@/server/services/interviews";
import { saveJobs, storeJobs } from "@/server/services/jobs";
import { updatePreferences, updateProfile } from "@/server/services/profile";
import { addClaim } from "@/server/services/proof";
import { assembleFor, publishPortfolio, startLetter, startPortfolio } from "@/server/services/studio";

/**
 * Made-up people, employers and messages, with something in every state a screen
 * can show. Every address ends in .example or .test, which can never belong to
 * anyone, and every company name says "(sample)". Nothing here contacts anyone.
 */
/** The address the stand-in for Google signs everyone in with. */
export const SAMPLE_GMAIL = "meera.sample@gmail.example";
const DAY = 86_400_000, ago = (days: number, hours = 0) => new Date(Date.now() - days * DAY - hours * 3_600_000).toISOString();
const why = (...r: [Reason["effect"], string][]): Reason[] => r.map(([effect, text]) => ({ effect, text }));
const ADVERT = `About the role
You'll build and run the services our customers use every day, in a team of six.

What you'll do
- Design and ship APIs in TypeScript and Node.js
- Look after PostgreSQL, from schema changes to slow queries
- Share the on-call rota, one week in six

What we're looking for
- Three or more years building backend services
- Good working knowledge of TypeScript and PostgreSQL
- Experience with Docker and AWS
- Kafka or another message queue is a plus

What you get
- 25 days of leave plus public holidays
- A yearly learning budget`;
const QUESTIONS: JobDraft["questions"] = [
  { name: "first_name", label: "First name", type: "text", required: true, options: [] }, { name: "last_name", label: "Last name", type: "text", required: true, options: [] },
  { name: "email", label: "Email", type: "text", required: true, options: [] }, { name: "phone", label: "Phone", type: "text", required: false, options: [] }, { name: "resume", label: "Resume", type: "file", required: true, options: [] },
  { name: "question_1", label: "What is your notice period?", type: "text", required: true, options: [] }, { name: "question_2", label: "Why do you want to work with us?", type: "textarea", required: false, options: [] },
  { name: "question_3", label: "Are you allowed to work in India?", type: "select", required: true, options: [{ label: "Yes", value: "1" }, { label: "No", value: "0" }] }, { name: "gender", label: "Gender", type: "select", required: false, options: [{ label: "Woman", value: "w" }, { label: "Man", value: "m" }, { label: "I'd rather not say", value: "x" }] },
];
const COMPANIES = {
  lanternfish: ["Lanternfish Labs (sample)", "Developer tools", "Pune, India", "verified", "done"], quillmark: ["Quillmark (sample)", "Publishing software", "London, United Kingdom", "verified", "done"],
  tessera: ["Tessera Freight (sample)", "Logistics", "Bengaluru, India", "likely", "partial"], harbour: ["Harbour & Pine (sample)", "Online retail", "Singapore", "likely", "done"],
  marigold: ["Marigold Health (sample)", "Health care software", "Hyderabad, India", "verified", "done"], copperline: ["Copperline (sample)", "Energy", null, "unverified", "failed"],
  northlight: ["Northlight Studio (sample)", "Design software", "Berlin, Germany", "likely", "done"], swiftcash: ["Swiftcash Global (sample)", null, null, "unverified", "none"],
} as const;
type Co = keyof typeof COMPANIES;

async function vacancy(n: number, co: Co, title: string, o: Partial<JobDraft> & { status: string; reasons: Reason[]; source?: string; days?: number }): Promise<string> {
  const { status, reasons, source = "greenhouse", days = 4, ...draft } = o, board = `sample-${co}`, externalId = `${board}:${9000 + n}`, url = `https://careers.${co}.example/jobs/${9000 + n}`;
  const { ids } = await storeJobs(source, [{ externalId, boardToken: board, companyName: COMPANIES[co][0], companyDomain: `${co}.example`, title, description: ADVERT, location: "Pune, India", country: "IN", city: "Pune", workplace: "hybrid", employment: "full_time", level: "mid",
    salaryMin: 1_800_000, salaryMax: 2_600_000, salaryCurrency: "INR", salaryPeriod: "year", url, applyUrl: url, questions: source === "greenhouse" ? QUESTIONS : null, postedAt: ago(days), ...draft }], { listing: "open" });
  await db.all(sql`update jobs set verification_status = ${status}, verification_reasons = ${json(reasons)}, verified_at = ${ago(0, 3)}, closed_at = ${["closed", "expired"].includes(status) ? ago(1) : null} where id = ${ids[0]}`);
  return ids[0]!;
}
async function person(u: string, co: Co, name: string, title: string, email: string | null, o: { origin?: string; status?: string; confidence?: number; quote?: string } = {}) {
  const c = (await db.one<{ id: string }>(sql`select id from companies where domain = ${`${co}.example`}`))!, page = `https://${co}.example/team`;
  const r = (await db.one<{ id: string }>(sql`insert into contacts (user_id, company_id, full_name, title, department, profile_url, relevance_tier, confidence, saved, last_checked_at) values (${u}, ${c.id}, ${name}, ${title}, ${familyOf(title)}, ${page}, ${relevance(title, "engineering")?.tier ?? null}, 0.9, ${name.length % 2 === 0}, ${ago(2)}) returning id`))!;
  await db.all(sql`insert into contact_sources (user_id, contact_id, kind, url, quote) values (${u}, ${r.id}, 'company_site', ${page}, ${o.quote ?? `${name}, ${title}`})`);
  if (!email) return { id: r.id, emailId: null };
  const origin = o.origin ?? "provider", status = o.status ?? "valid", method = { public: "Published on the company's site", provider: "Hunter Email Finder", inferred: "Built from the pattern other addresses here follow", user: "Added by you" }[origin]!;
  const e = await db.one<{ id: string }>(sql`insert into contact_emails (user_id, contact_id, email, origin, provider, source_url, method, status, confidence, last_checked_at) values (${u}, ${r.id}, ${`${email}@${co}.example`}, ${origin}, ${origin === "provider" ? "hunter" : null}, ${origin === "public" ? page : null}, ${method}, ${status}, ${o.confidence ?? null}, ${status === "unverified" ? null : ago(1)}) returning id`);
  return { id: r.id, emailId: e!.id };
}
/** Puts a pack together without asking an employer's site for its form. */
async function pack(u: string, jobId: string, o: { letter?: boolean; contactId?: string; fill?: boolean } = {}): Promise<string> {
  const resume = await assembleFor(u, jobId), letter = o.letter === false ? null : await startLetter(u, jobId);
  if (letter) await db.all(sql`update cover_letters set paragraphs = ${json([{ text: "Dear Hiring Team,", claimIds: [] }, { text: "I build backend services in TypeScript and PostgreSQL, and I'd like to do that with your team.", claimIds: [] }, { text: "Kind regards,\nMeera Sample", claimIds: [] }])} where id = ${letter}`);
  const { id } = (await db.one<{ id: string }>(sql`insert into applications (user_id, job_id, status, resume_id, cover_letter_id, contact_id) values (${u}, ${jobId}, 'ready_for_review', ${resume}, ${letter}, ${o.contactId ?? null}) returning id`))!;
  const given: Record<string, [string | null, string]> = { first_name: ["Meera", "profile"], last_name: ["Sample", "profile"], email: ["sample@example.test", "profile"], question_1: o.fill === false ? [null, "missing"] : ["30 days", "profile"], question_3: ["1", "user"] };
  const { questions } = (await db.one<{ questions: JobDraft["questions"] }>(sql`select questions from jobs where id = ${jobId}`))!;
  for (const [i, q] of (questions ?? []).filter((x) => x.type !== "file").entries()) await db.all(sql`insert into application_answers (user_id, application_id, field_name, label, field_type, required, options, answer, source, position) values (${u}, ${id}, ${q.name}, ${q.label}, ${q.type}, ${q.required}, ${json(q.options)}, ${given[q.name]?.[0] ?? null}, ${given[q.name]?.[1] ?? "missing"}, ${i})`);
  await db.all(sql`insert into application_events (user_id, application_id, type, from_status, to_status) values (${u}, ${id}, 'status', 'preparing', 'ready_for_review')`);
  return id;
}
async function approve(u: string, id: string) {
  await approveApplication(u, id, (await getPack(u, id)).hash);
  await db.all(sql`update approvals set effective_at = now() - interval '1 minute' where subject_id = ${id}`);
}
/** An attempt to send it, moved as far as asked. The employer's page is never opened. */
async function attempt(u: string, id: string, method: "manual" | "extension"): Promise<string> {
  const p = await getPack(u, id);
  return (await db.one<{ id: string }>(sql`insert into application_submissions (user_id, application_id, approval_id, method, status, application_url, snapshot) values (${u}, ${id}, ${p.approval!.id}, ${method}, ${method === "manual" ? "manual_action_required" : "form_filled"}, ${p.snapshot.job.applyUrl}, ${json(p.snapshot)}) returning id`))!.id;
}
/** Moves everything about an application back in time, so histories read like real ones. */
async function age(id: string, days: number) {
  const by = sql`make_interval(days => ${days}::int)`;
  await db.all(sql`update application_events set created_at = created_at - ${by} where application_id = ${id}`);
  await db.all(sql`update application_submissions set created_at = created_at - ${by}, submitted_at = submitted_at - ${by}, confirmed_at = confirmed_at - ${by} where application_id = ${id}`);
  await db.all(sql`update applications set created_at = created_at - ${by}, submitted_at = submitted_at - ${by} where id = ${id}`);
}
async function sent(u: string, draftId: string, days: number, o: { status?: "sent" | "unknown"; replied?: number; follow?: "due" | "scheduled" | "cancelled"; due?: number } = {}) {
  const { preview, hash } = await reviewEmail(u, draftId), d = await getDraft(u, draftId), status = o.status ?? "sent", at = ago(days);
  const a = (await db.one<{ id: string }>(sql`insert into approvals (user_id, subject_type, subject_id, decision, snapshot, snapshot_hash, decided_at, effective_at) values (${u}, 'email', ${draftId}, 'approved', ${json({ ...preview, from: SAMPLE_GMAIL })}, ${hash}, ${at}, ${at}) returning id`))!;
  const s = (await db.one<{ id: string }>(sql`insert into sent_emails (user_id, draft_id, approval_id, kind, job_id, application_id, to_email, to_name, subject, body, status, gmail_message_id, gmail_thread_id, error, created_at, sent_at, replied_at)
    values (${u}, ${draftId}, ${a.id}, ${d.kind}, ${d.job_id}, ${d.application_id}, ${d.to_email}, ${d.to_name}, ${d.subject}, ${fullBody(d)}, ${status}, ${status === "sent" ? `sample-${draftId.slice(0, 8)}` : null}, null, ${status === "unknown" ? "Gmail didn't respond." : null}, ${at}, ${status === "sent" ? at : null}, ${o.replied ? ago(o.replied) : null}) returning id`))!;
  await db.all(sql`update email_drafts set status = ${status}, updated_at = ${at} where id = ${draftId}`);
  if (o.follow) await db.all(sql`insert into follow_ups (user_id, sent_email_id, application_id, due_at, status) values (${u}, ${s.id}, ${d.application_id}, ${ago(-(o.due ?? 7 - days))}, ${o.follow})`);
  return s.id;
}

export async function fillSample(u: string) {
  await updateProfile(u, { full_name: "Meera Sample", contact_email: "sample@example.test", phone: null, country: "IN", city: "Pune", headline: "Backend engineer", summary: "I build backend services and look after the databases behind them.", notice_period_days: 30, work_authorization: ["IN"] });
  await updatePreferences(u, { roles: ["Backend engineer", "Platform engineer"], countries: ["IN", "GB"], cities: ["Pune", "Bengaluru"], workplace_types: ["remote", "hybrid"], employment_types: ["full_time"], experience_level: "mid", years_experience: 4, salary_min: 1_800_000, salary_currency: "INR", daily_email_limit: 10 });
  await db.all(sql`update profiles set onboarding_completed_at = now() where user_id = ${u}`);
  await addClaim(u, { kind: "experience", title: "Backend engineer", description: "Built the billing API in TypeScript and Node.js, used by 40 teams.\nMoved the main PostgreSQL database with no downtime.", data: { organisation: "Example Orbit", start: "2022-06", current: true, tech: ["TypeScript", "Node.js", "PostgreSQL"] } });
  await addClaim(u, { kind: "internship", title: "Software intern", description: "Wrote the test suite for the order importer.", data: { organisation: "Example Mill", start: "2021-05", end: "2021-08", tech: ["Python"] } });
  await addClaim(u, { kind: "project", title: "Night bus finder", description: "Shows which night buses still run near you.\nHandles 2,000 stops and works offline.", data: { url: "https://example.test/night-bus", tech: ["TypeScript", "Docker"] } });
  await addClaim(u, { kind: "education", title: "B.E. in Computer Engineering", description: "", data: { organisation: "Example Institute of Technology", start: "2018", end: "2022", grade: "8.7 CGPA" } });
  for (const s of ["TypeScript", "Node.js", "PostgreSQL", "Docker", "Python"]) await addClaim(u, { kind: "skill", title: s, description: "", data: {} });
  await db.all(sql`insert into claims (user_id, kind, title, description, status, confidence, origin, source_quote) values (${u}, 'achievement', 'Won the college hackathon', 'First of 60 teams.', 'unverified', 0.7, 'resume', 'Winner, college hackathon 2021'), (${u}, 'certification', 'AWS Certified Developer', '', 'needs_evidence', 0.5, 'resume', 'AWS Certified Developer'), (${u}, 'skill', 'Kubernetes', '', 'rejected', 0.4, 'resume', 'Kubernetes')`);
  await db.all(sql`insert into evidence (user_id, claim_id, type, title, url, note, check_status, checked_at) select ${u}, id, 'url', 'Source code', 'https://example.test/night-bus', 'The README lists who built what.', 'supports', now() from claims where user_id = ${u} and kind = 'project' limit 1`);

  const good = why(["for", "It's on the company's own careers board."], ["for", "The board still lists it."], ["for", "The company's website matches."]);
  const j = {
    payments: await vacancy(1, "lanternfish", "Backend Engineer, Payments", { status: "verified", reasons: good, days: 12 }), platform: await vacancy(2, "quillmark", "Platform Engineer", { status: "verified", reasons: good, location: "London, United Kingdom", country: "GB", city: "London", salaryMin: 60_000, salaryMax: 75_000, salaryCurrency: "GBP", days: 20 }),
    data: await vacancy(3, "tessera", "Software Engineer, Data", { status: "likely_genuine", reasons: why(["for", "It's on the company's own careers board."], ["neutral", "We couldn't read the company's website."]), location: "Bengaluru, India", city: "Bengaluru" }), senior: await vacancy(4, "harbour", "Senior Backend Engineer", { status: "verified", reasons: good, workplace: "remote", location: "Remote, India", city: null, level: "senior" }),
    api: await vacancy(5, "marigold", "API Engineer", { status: "verified", reasons: good, location: "Hyderabad, India", city: "Hyderabad" }), full: await vacancy(6, "copperline", "Full Stack Developer", { status: "needs_review", reasons: why(["neutral", "It was posted more than 45 days ago."], ["neutral", "We found it on a job site, not on the company's own page."]), source: "remotive", days: 52 }),
    design: await vacancy(7, "northlight", "Backend Developer", { status: "verified", reasons: good, workplace: "remote", location: "Remote, Germany", country: "DE", city: null, salaryMin: null, salaryMax: null, days: 34 }), sre: await vacancy(8, "tessera", "Site Reliability Engineer", { status: "closed", reasons: why(["against", "The company's board no longer lists it."]), location: "Bengaluru, India", city: "Bengaluru", days: 40 }),
    python: await vacancy(9, "copperline", "Python Developer", { status: "expired", reasons: why(["against", "Its closing date has passed."]), source: "remotive", days: 70 }), cash: await vacancy(10, "swiftcash", "Junior Developer, no interview needed", { status: "suspicious", reasons: why(["against", "The advert asks applicants to pay a fee."], ["against", "It asks people to apply on a messaging app."]), source: "arbeitnow", level: "entry", salaryMin: 9_000_000, salaryMax: null, description: "Earn from home! Pay a small registration fee and message us to start today. ".repeat(6) }),
    intern: await vacancy(11, "lanternfish", "Engineering Intern", { status: "unverified", reasons: why(["neutral", "We haven't checked this one yet."]), employment: "internship", level: "intern", salaryMin: 40_000, salaryMax: null, salaryPeriod: "month", days: 1 }), growth: await vacancy(12, "quillmark", "Growth Marketing Lead", { status: "verified", reasons: good, location: "London, United Kingdom", country: "GB", city: "London", level: "lead", days: 6, questions: null }),
  };
  for (const [k, [name, industry, hq, verified, research]] of Object.entries(COMPANIES)) {
    const site = `https://${k}.example`, fact = (value: string) => ({ value, source: "Company website", url: `${site}/about`, checkedAt: ago(2) }), known = research === "done" || research === "partial";
    await db.all(sql`update companies set website = ${site}, careers_url = ${known ? `${site}/careers` : null}, description = ${known ? `${name.replace(" (sample)", "")} is a made-up company, used to try things out.` : null}, industry = ${industry}, headquarters = ${hq}, size = ${known ? "120 people" : null}, founded = ${known ? "2015" : null}, locations = ${array(hq ? [hq] : [])},
      facts = ${json(known ? { description: fact("A made-up company, used to try things out."), ...(industry ? { industry: fact(industry) } : {}), ...(hq ? { headquarters: fact(hq) } : {}), founded: fact("2015"), size: fact("120 people") } : {})}, verification_status = ${verified}, verification_reasons = ${json(known ? why(["for", "Its website is live and names the company."]) : [])},
      research_status = ${research}, research_error = ${research === "failed" ? "The website didn't answer." : research === "partial" ? "We couldn't read the team page." : null}, last_researched_at = ${research === "none" ? null : ago(2)} where domain = ${`${k}.example`}`);
  }
  const p = {
    ines: await person(u, "lanternfish", "Ines Example", "Chief Technology Officer", "ines", { origin: "public" }), ravi: await person(u, "lanternfish", "Ravi Placeholder", "Engineering Manager", "ravi.placeholder", { confidence: 94 }), owen: await person(u, "quillmark", "Owen Invented", "Head of Engineering", "owen", { status: "accept_all", confidence: 71 }),
    tara: await person(u, "quillmark", "Tara Fictional", "Technical Recruiter", "tara.f", { origin: "inferred", status: "unverified" }), sol: await person(u, "tessera", "Sol Pretend", "Engineering Lead", "sol", { status: "unknown", confidence: 55 }), wen: await person(u, "harbour", "Wen Made-Up", "VP Engineering", "wen", { origin: "inferred", status: "invalid" }),
    ada: await person(u, "marigold", "Ada Imaginary", "Chief Technology Officer", "ada.imaginary", { confidence: 97 }), kit: await person(u, "northlight", "Kit Notreal", "Founder", "kit", { origin: "user", status: "valid" }), noa: await person(u, "harbour", "Noa Stand-In", "Talent Partner", null),
  };
  for (const [co, name, title, quote] of [["lanternfish", "Ines Example", "Chief Technology Officer", "Ines Example, CTO, leads our engineering team."], ["quillmark", "Owen Invented", "Head of Engineering", "Owen Invented runs engineering."], ["marigold", "Ada Imaginary", "Chief Technology Officer", "Ada Imaginary, CTO and co-founder."], ["northlight", "Kit Notreal", "Founder", "Started by Kit Notreal in 2015."]] as const)
    await db.all(sql`insert into company_leadership (company_id, full_name, title, department, source_url, source_kind, evidence_quote, confidence) select id, ${name}, ${title}, ${familyOf(title)}, ${`https://${co}.example/team`}, 'company_site', ${quote}, 0.9 from companies where domain = ${`${co}.example`} on conflict do nothing`);

  await saveJobs(u, [j.intern, j.growth], true);
  await assembleFor(u, null); await startPortfolio(u); await publishPortfolio(u, true).catch(() => {});
  const review = await pack(u, j.data, { fill: false, contactId: p.sol.id }), approved = await pack(u, j.senior, { contactId: p.wen.id }), api = await pack(u, j.api, { contactId: p.ada.id }), full = await pack(u, j.full, { letter: false }), pay = await pack(u, j.payments, { contactId: p.ravi.id }), platform = await pack(u, j.platform, { contactId: p.owen.id }), offer = await pack(u, j.design, { contactId: p.kit.id });
  await db.all(sql`update jobs set verification_status = 'verified', closed_at = null where id in (${j.sre}, ${j.python})`);
  const sre = await pack(u, j.sre), python = await pack(u, j.python, { letter: false });
  for (const id of [approved, api, full, pay, platform, offer, sre]) await approve(u, id);
  const how = { source: "page_detected", detail: "Thank you for applying. We've received your application.", actor: "extension" } as const;
  await moveSubmission(u, await attempt(u, api, "extension"), "submit_pressed", { actor: "extension" });
  await moveSubmission(u, await attempt(u, full, "extension"), "failed", { error: "Their form showed an error: the resume file was refused." });
  await reportOutcome(u, await attempt(u, pay, "manual"), true, "Reference SAMPLE-1042");
  for (const id of [platform, offer, sre]) { const s = await attempt(u, id, "extension"); await moveSubmission(u, s, "submit_pressed", { actor: "extension" }); await moveSubmission(u, s, "confirmed", how); }
  await updateStatus(u, [platform], "interview"); await updateStatus(u, [offer], "interview"); await updateStatus(u, [offer], "offer", "They called with an offer and will send it in writing."); await updateStatus(u, [sre], "rejected", "They went with someone who has run Kubernetes."); await updateStatus(u, [python], "withdrawn");
  await db.all(sql`update jobs set verification_status = 'closed', closed_at = ${ago(1)} where id = ${j.sre}`); await db.all(sql`update jobs set verification_status = 'expired', closed_at = ${ago(1)} where id = ${j.python}`);
  await addNote(u, pay, "Ravi said the team is hiring for two seats."); await addNote(u, platform, "First call was with Tara. Second one covers system design.");
  for (const [id, days] of [[api, 1], [full, 3], [pay, 9], [platform, 14], [offer, 30], [sre, 25], [python, 33]] as const) await age(id, days);

  const mail = (c: { emailId: string | null }, jobId: string, applicationId: string | null) => draftEmail(u, { contactEmailId: c.emailId!, jobId, applicationId, useClaude: false });
  await mail(p.ravi, j.intern, null);
  await db.all(sql`update email_drafts set status = 'failed', error = 'Google ended the connection to your Gmail. Connect it again, then approve this email.' where id = ${await mail(p.sol, j.data, review)}`);
  await sent(u, await mail(p.ada, j.api, api), 0.02, { status: "unknown" });
  await sent(u, await mail(p.ravi, j.payments, pay), 9, { follow: "due" }); await sent(u, await mail(p.ines, j.payments, pay), 8, { replied: 6, follow: "cancelled" }); await sent(u, await mail(p.owen, j.platform, platform), 3, { follow: "scheduled" }); await sent(u, await mail(p.kit, j.design, offer), 0.3, { follow: "scheduled", due: 12 });

  const [talk] = await db.all<{ id: string }>(sql`select id from interviews where application_id = ${platform}`), talkId = talk?.id ?? (await startInterview(u, platform)), at = new Date(Date.now() + 3 * DAY); at.setUTCHours(9, 30, 0, 0);
  await prepare(u, talkId, false); await saveInterview(u, talkId, { scheduledAt: at.toISOString(), durationMinutes: 60, location: "Video call, link to follow", notes: "Owen and one engineer. They'll ask about databases.", status: "scheduled" });
  const a1 = await practise(u, talkId, "Describe a piece of work that went wrong.", "A migration locked a busy table for four minutes. I had tested it on a small copy. Since then I run every migration against a full-size copy first.", false);
  await practise(u, talkId, "Why this role?", "I like looking after databases, and this team runs its own.", false);
  await db.all(sql`update interview_answers set feedback = ${json({ works: ["You say plainly what went wrong and that it was yours.", "You finish with what you changed."], improve: ["Say what the four minutes meant for customers."], unsupported: ["Your confirmed claims don't mention this migration."], structure: "clear" })} where id = ${a1.id}`);
  const [past] = await db.all<{ id: string }>(sql`select id from interviews where application_id = ${offer}`), pastId = past?.id ?? (await startInterview(u, offer));
  await saveInterview(u, pastId, { scheduledAt: ago(16), durationMinutes: 45, location: "Phone", notes: "Friendly. They asked about offline work.", status: "completed" });

  await db.all(sql`insert into subscriptions (user_id, plan_id, status, razorpay_subscription_id, current_start, current_end) values (${u}, 'pro', 'active', ${`sub_sample_${u.slice(0, 8)}`}, ${ago(12)}, ${ago(-18)})`);
  await db.all(sql`insert into payments (user_id, provider_payment_id, amount_minor, currency, status, created_at) values (${u}, ${`pay_sample_${u.slice(0, 6)}b`}, 49900, 'INR', 'captured', ${ago(12)}), (${u}, ${`pay_sample_${u.slice(0, 6)}a`}, 49900, 'INR', 'failed', ${ago(12, 1)})`);
  await transaction(async (t) => { for (const [bucket, n, reason] of [["application_packs", 9, "Application pack"], ["emails", 5, "Email"], ["contact_lookups", 14, "Contact lookup"], ["ai_documents", 22, "Tailored resume"]] as const) for (let i = 0; i < n; i++) await t.all(sql`insert into credit_log (user_id, bucket, delta, kind, reason, idempotency_key, created_at) values (${u}, ${bucket}, -1, 'use', ${`${reason} (sample)`}, ${`sample:${bucket}:${i}`}, ${ago(i % 11, i)})`); });
  await db.all(sql`insert into credit_log (user_id, bucket, delta, kind, reason, idempotency_key, created_at) values (${u}, 'application_packs', 1, 'refund', 'The vacancy had closed', 'refund:sample:application_packs:1', ${ago(1)}), (${u}, 'ai_documents', 10, 'grant', 'Thanks for the bug report', 'grant:sample', ${ago(2)})`);
  for (const [provider, operation, n, cost, bad] of [["anthropic", "resume.tailor", 9, 61_000, 0], ["hunter", "email_finder", 12, 34_000, 2], ["hunter", "email_verifier", 5, 17_000, 0], ["gmail", "send", 5, 0, 1]] as const)
    for (let i = 0; i < n; i++) await db.all(sql`insert into provider_usage (user_id, provider, operation, status, cost_micros, latency_ms, error, created_at) values (${u}, ${provider}, ${operation}, ${i < bad ? "failed" : "ok"}, ${i < bad ? 0 : cost}, ${400 + i * 37}, ${i < bad ? "Sample failure" : null}, ${ago(0, i / 4)})`);
  await notify(u, { kind: "application", title: "Software Engineer, Data is ready to review", body: "Check it, fill any gaps, then approve or skip it.", href: "/approvals" });
  return { applications: { review, approved, api, full, pay, platform, offer, sre, python }, jobs: j, contacts: p, interviews: { next: talkId, past: pastId } };
}

/** Things only an administrator sees, and the settings the browser tests rely on. */
export async function fillAdminSample() {
  await db.all(sql`delete from source_boards`);
  for (const [k, [name]] of Object.entries(COMPANIES)) if (!["copperline", "swiftcash"].includes(k)) await db.all(sql`insert into source_boards (source_id, board_token, company_name, company_domain, last_synced_at, last_status, last_count) values ('greenhouse', ${`sample-${k}`}, ${name}, ${`${k}.example`}, ${ago(0, 5)}, 'ok', 2)`);
  await db.all(sql`update app_config set value = '5' where key = 'approval_undo_seconds'`);
  await db.all(sql`insert into error_log (request_id, scope, message, created_at) values ('sample-1', 'rpc:contacts.find', 'Sample: Hunter returned an error (500).', ${ago(0, 2)}), ('sample-2', 'job:sync_board', 'Sample: the board took too long to answer.', ${ago(1)})`);
  await db.all(sql`insert into background_jobs (type, status, attempts, last_error, finished_at) values ('sync_board', 'dead', 4, 'Sample: the board took too long to answer.', ${ago(1)}), ('send_email', 'dead', 1, 'Sample: the process stopped halfway.', ${ago(2)})`);
}

