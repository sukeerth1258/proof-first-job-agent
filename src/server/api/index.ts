import "server-only";
import { z } from "zod";
import { letterContent, portfolioContent, PORTFOLIO_TEMPLATES, resumeContent, TEMPLATES } from "@/lib/documents";
import { EMPLOYMENTS, claimInput, preferencesInput, profileInput } from "@/lib/profile";
import { FAMILIES } from "@/lib/roles";
import { endSession } from "../auth";
import { endpoint } from "../rpc";
import * as account from "../services/account";
import * as admin from "../services/admin";
import * as apps from "../services/applications";
import * as billing from "../services/billing";
import * as companies from "../services/companies";
import * as contacts from "../services/contacts";
import * as documents from "../services/documents";
import * as email from "../services/email";
import * as interviews from "../services/interviews";
import * as jobs from "../services/jobs";
import * as profile from "../services/profile";
import * as proof from "../services/proof";
import * as studio from "../services/studio";
import * as submission from "../services/submission";

const id = z.uuid(), ids = z.array(id).min(1).max(100), none = z.object({}), byId = z.object({ id }), byIds = z.object({ ids });
const text = (max: number) => z.string().trim().max(max), line = (max: number) => text(max).min(1, "Fill this in.");
const note = z.string().trim().max(5000);
const httpUrl = z.url({ protocol: /^https?$/, error: "Use a full web address starting with https://" }).max(500);
const slow: [number, number] = [20, 60], paid: [number, number] = [30, 300];

export const api = {
  /* You */
  "profile.save": endpoint({ input: profileInput, run: (i, v) => profile.updateProfile(v.userId, i) }),
  "preferences.save": endpoint({ input: preferencesInput, run: (i, v) => profile.updatePreferences(v.userId, i) }),
  "profile.finish": endpoint({ input: none, run: (_, v) => profile.finishOnboarding(v.userId) }),
  "theme.set": endpoint({ input: z.object({ theme: z.enum(["light", "dark", "system"]) }), run: (i, v) => profile.setTheme(v.userId, i.theme) }),
  "github.start": endpoint({ input: none, limit: slow, run: (_, v) => profile.startGithubCheck(v.userId) }),
  "github.finish": endpoint({ input: none, limit: slow, run: (_, v) => profile.finishGithubCheck(v.userId) }),
  "github.import": endpoint({ input: none, limit: slow, run: (_, v) => proof.importGithub(v.userId) }),
  "claims.add": endpoint({ input: claimInput, run: (i, v) => proof.addClaim(v.userId, i) }),
  "claims.update": endpoint({ input: byId.extend({ claim: claimInput }), run: (i, v) => proof.updateClaim(v.userId, i.id, i.claim) }),
  "claims.decide": endpoint({ input: byIds.extend({ decision: z.enum(["confirm", "reject", "needs_evidence", "delete"]) }), work: "now", run: (i, v) => proof.decideClaims(v.userId, i.ids, i.decision) }),
  "evidence.add": endpoint({ input: z.object({ claimId: id, type: z.enum(["url", "file", "note"]), title: line(200), url: httpUrl.nullish(), documentId: id.nullish(), note: text(2000).nullish() }), work: "now", run: ({ claimId, ...e }, v) => proof.addEvidence(v.userId, claimId, e) }),
  "evidence.remove": endpoint({ input: byId, run: (i, v) => proof.removeEvidence(v.userId, i.id) }),
  "evidence.recheck": endpoint({ input: byId, limit: slow, work: "now", run: (i, v) => proof.recheckEvidence(v.userId, i.id) }),
  "documents.delete": endpoint({ input: byIds, run: (i, v) => documents.deleteDocuments(v.userId, i.ids) }),
  "notices.list": endpoint({ input: none, run: (_, v) => account.notices(v.userId) }),
  "notices.read": endpoint({ input: z.object({ ids: ids.optional() }), run: (i, v) => account.readNotices(v.userId, i.ids).then(() => null) }),
  "stop.set": endpoint({ input: z.object({ on: z.boolean() }), run: (i, v) => account.setEmergencyStop(v.userId, i.on) }),
  "account.delete": endpoint({ input: z.object({ confirm: z.literal("DELETE") }), limit: [5, 3600], run: async (_, v) => { await account.deleteAccount(v.userId); await endSession(); } }),

  /* Jobs and companies */
  "jobs.search": endpoint({
    input: z.object({ source: z.enum(jobs.SOURCE_IDS), searchId: id, query: z.object({ text: text(200).default(""), country: z.string().regex(/^[A-Z]{2}$/).optional(), city: text(100).optional(), remote: z.boolean().optional(), maxDaysOld: z.number().int().min(1).max(90).optional(), salaryMin: z.number().int().positive().optional(), employment: z.enum(EMPLOYMENTS).optional() }) }),
    limit: [60, 300], work: "now", run: (i, v) => jobs.searchSource(v.userId, i.source, i.query, i.searchId),
  }),
  "jobs.save": endpoint({ input: byIds.extend({ saved: z.boolean() }), run: (i, v) => jobs.saveJobs(v.userId, i.ids, i.saved) }),
  "jobs.recheck": endpoint({ input: z.object({ ids: z.array(id).min(1).max(10) }), limit: slow, run: (i) => Promise.all(i.ids.map((x) => jobs.recheckJob(x).then((r) => ({ id: x, status: r.status })))) }),
  "jobs.prepare": endpoint({ input: z.object({ ids: z.array(id).min(1).max(20) }), limit: slow, work: "now", run: (i, v) => apps.requestPrepare(v.userId, i.ids) }),
  "companies.add": endpoint({ input: z.object({ name: line(200), website: line(300) }), limit: slow, run: (i) => companies.addCompany(i.name, i.website) }),
  "companies.setDomain": endpoint({ input: byId.extend({ website: line(300) }), limit: slow, run: (i) => companies.setCompanyDomain(i.id, i.website) }),
  "companies.research": endpoint({ input: z.object({ ids: z.array(id).min(1).max(10) }), limit: slow, work: "now", run: async (i, v) => { for (const x of i.ids) await companies.requestResearch(x, v.userId); return i.ids.length; } }),
  "companies.discover": endpoint({ input: z.object({ query: line(300) }), limit: paid, run: (i, v) => contacts.discoverCompanies(v.userId, i.query) }),
  "companies.findDomain": endpoint({ input: byId, limit: paid, run: (i, v) => contacts.findCompanyDomain(v.userId, i.id) }),

  /* Contacts */
  "contacts.find": endpoint({ input: z.object({ companyId: id, jobId: id.optional(), family: z.enum(FAMILIES).optional() }), limit: paid, run: ({ companyId, ...o }, v) => contacts.findContacts(v.userId, companyId, o) }),
  "contacts.findAcross": endpoint({ input: z.object({ companyIds: z.array(id).min(1).max(20), family: z.enum(FAMILIES) }), limit: paid, run: (i, v) => contacts.findAcrossCompanies(v.userId, i.companyIds, i.family) }),
  "contacts.findEmail": endpoint({ input: byId, limit: paid, run: (i, v) => contacts.findEmailFor(v.userId, i.id) }),
  "contacts.verify": endpoint({ input: z.object({ emailId: id }), limit: paid, run: (i, v) => contacts.verifyContactEmail(v.userId, i.emailId) }),
  "contacts.add": endpoint({ input: z.object({ companyId: id, name: line(200), title: text(200).nullable(), email: z.email("That email address doesn't look right.").nullable(), sourceUrl: httpUrl.nullable() }), run: (i, v) => contacts.addContactByHand(v.userId, i) }),
  "contacts.save": endpoint({ input: byIds.extend({ saved: z.boolean() }), run: (i, v) => contacts.saveContacts(v.userId, i.ids, i.saved) }),
  "contacts.delete": endpoint({ input: byIds, run: (i, v) => contacts.deleteContacts(v.userId, i.ids) }),
  "contacts.block": endpoint({ input: byId, run: (i, v) => contacts.blockContact(v.userId, i.id) }),

  /* Documents we write */
  "resumes.create": endpoint({ input: z.object({ jobId: id.nullable(), useClaude: z.boolean(), template: z.enum(TEMPLATES).default("classic") }), limit: slow, run: async (i, v) => (i.useClaude && i.jobId ? studio.tailorFor(v.userId, i.jobId, { template: i.template }) : { id: await studio.assembleFor(v.userId, i.jobId, i.template), dropped: [] }) }),
  "resumes.save": endpoint({ input: byId.extend({ title: line(200), template: z.enum(TEMPLATES), content: resumeContent, version: z.number().int() }), run: ({ id: x, ...i }, v) => studio.saveResume(v.userId, x, i) }),
  "resumes.restore": endpoint({ input: byId.extend({ version: z.number().int() }), run: (i, v) => studio.restoreVersion(v.userId, i.id, i.version) }),
  "resumes.duplicate": endpoint({ input: byId, run: (i, v) => studio.duplicateResume(v.userId, i.id) }),
  "resumes.delete": endpoint({ input: byIds, run: (i, v) => studio.deleteResumes(v.userId, i.ids) }),
  "letters.create": endpoint({ input: z.object({ jobId: id, useClaude: z.boolean() }), limit: slow, run: async (i, v) => (i.useClaude ? studio.writeLetter(v.userId, i.jobId) : { id: await studio.startLetter(v.userId, i.jobId), dropped: [] }) }),
  "letters.save": endpoint({ input: byId.extend({ title: line(200), paragraphs: letterContent, version: z.number().int() }), run: ({ id: x, ...i }, v) => studio.saveLetter(v.userId, x, i) }),
  "letters.delete": endpoint({ input: byIds, run: (i, v) => studio.deleteLetters(v.userId, i.ids) }),
  "portfolio.start": endpoint({ input: none, run: (_, v) => studio.startPortfolio(v.userId) }),
  "portfolio.save": endpoint({ input: z.object({ slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, "Use 3 to 40 small letters, numbers and hyphens."), template: z.enum(PORTFOLIO_TEMPLATES), content: portfolioContent }), run: (i, v) => studio.savePortfolio(v.userId, i) }),
  "portfolio.publish": endpoint({ input: z.object({ on: z.boolean() }), run: (i, v) => studio.publishPortfolio(v.userId, i.on) }),

  /* Applications */
  "applications.answer": endpoint({ input: z.object({ applicationId: id, answerId: id, value: text(5000).nullable() }), run: (i, v) => apps.saveAnswer(v.userId, i.applicationId, i.answerId, i.value) }),
  "applications.edit": endpoint({ input: byId.extend({ resumeId: id.optional(), letterId: id.nullable().optional(), contactId: id.nullable().optional(), includePortfolio: z.boolean().optional() }), run: ({ id: x, ...i }, v) => apps.editPack(v.userId, x, i) }),
  "applications.approve": endpoint({ input: byId.extend({ hash: z.string().length(64) }), run: (i, v) => apps.approveApplication(v.userId, i.id, i.hash) }),
  "applications.undo": endpoint({ input: byId, run: (i, v) => apps.undoApproval(v.userId, i.id) }),
  "applications.skip": endpoint({ input: byId, run: (i, v) => apps.skipApplication(v.userId, i.id) }),
  "applications.submit": endpoint({ input: byId.extend({ method: z.enum(["employer_api", "extension", "manual"]) }), limit: slow, work: "now", run: (i, v) => apps.startSubmission(v.userId, i.id, i.method) }),
  "applications.outcome": endpoint({ input: z.object({ submissionId: id, applied: z.boolean(), detail: text(500).optional() }), run: (i, v) => apps.reportOutcome(v.userId, i.submissionId, i.applied, i.detail) }),
  "applications.status": endpoint({ input: byIds.extend({ status: z.enum(apps.STATUSES), note: text(1000).optional() }), run: (i, v) => apps.updateStatus(v.userId, i.ids, i.status, i.note) }),
  "applications.note": endpoint({ input: byId.extend({ body: line(5000) }), run: (i, v) => apps.addNote(v.userId, i.id, i.body) }),
  "applications.delete": endpoint({ input: byIds, run: (i, v) => apps.deleteApplications(v.userId, i.ids) }),
  "extension.pair": endpoint({ input: none, limit: [10, 3600], run: (_, v) => submission.createExtensionToken(v.userId) }),
  "extension.revoke": endpoint({ input: none, run: (_, v) => submission.revokeExtension(v.userId) }),

  /* Email */
  "gmail.disconnect": endpoint({ input: none, run: (_, v) => email.disconnectGmail(v.userId) }),
  "email.draft": endpoint({ input: z.object({ contactEmailId: id, jobId: id.nullish(), applicationId: id.nullish(), useClaude: z.boolean() }), limit: slow, run: (i, v) => email.draftEmail(v.userId, i) }),
  "email.save": endpoint({ input: byId.extend({ subject: text(300), body: text(20_000), attachResumeId: id.nullable(), attachLetterId: id.nullable() }), run: ({ id: x, ...i }, v) => email.saveDraft(v.userId, x, i) }),
  "email.send": endpoint({ input: byId.extend({ hash: z.string().length(64) }), limit: slow, work: "undo", run: (i, v) => email.approveEmail(v.userId, i.id, i.hash) }),
  "email.undo": endpoint({ input: byId, run: (i, v) => email.undoEmail(v.userId, i.id) }),
  "email.delete": endpoint({ input: byIds, run: (i, v) => email.deleteDrafts(v.userId, i.ids) }),
  "email.settle": endpoint({ input: byId.extend({ wasSent: z.boolean() }), run: (i, v) => email.settleUnknown(v.userId, i.id, i.wasSent) }),
  "email.replied": endpoint({ input: byId, run: (i, v) => email.markReplied(v.userId, i.id) }),
  "followups.draft": endpoint({ input: byId, run: (i, v) => email.draftFollowUp(v.userId, i.id) }),
  "followups.move": endpoint({ input: byId.extend({ dueAt: z.iso.datetime().optional(), cancel: z.boolean().optional() }).refine((x) => x.cancel || x.dueAt, "Pick a date."), run: ({ id: x, ...i }, v) => email.moveFollowUp(v.userId, x, i) }),

  /* Interviews */
  "interviews.start": endpoint({ input: z.object({ applicationId: id }), run: (i, v) => interviews.startInterview(v.userId, i.applicationId) }),
  "interviews.save": endpoint({ input: byId.extend({ scheduledAt: z.iso.datetime().nullable(), durationMinutes: z.number().int().min(5).max(600), location: text(300).nullable(), notes: note.nullable(), status: z.enum(["preparing", "scheduled", "completed", "cancelled"]) }), run: ({ id: x, ...i }, v) => interviews.saveInterview(v.userId, x, i) }),
  "interviews.prepare": endpoint({ input: byId.extend({ useClaude: z.boolean() }), limit: slow, run: (i, v) => interviews.prepare(v.userId, i.id, i.useClaude) }),
  "interviews.practise": endpoint({ input: byId.extend({ question: line(1000), answer: line(8000), useClaude: z.boolean() }), limit: slow, run: (i, v) => interviews.practise(v.userId, i.id, i.question, i.answer, i.useClaude) }),

  /* Billing */
  "billing.budget": endpoint({ input: z.object({ dollars: z.number().min(0).max(1000) }), run: (i, v) => billing.setBudget(v.userId, Math.round(i.dollars * 1e6)).then(() => null) }),
  "billing.checkout": endpoint({ input: z.object({ planId: line(40) }), limit: [10, 600], run: (i, v) => billing.startCheckout(v.userId, i.planId) }),
  "billing.confirm": endpoint({ input: z.object({ paymentId: line(100), subscriptionId: line(100), signature: line(200) }), limit: [10, 600], run: (i, v) => billing.confirmCheckout(v.userId, i) }),
  "billing.cancel": endpoint({ input: none, run: (_, v) => billing.cancelPlan(v.userId) }),

  /* Administration */
  "admin.userStatus": endpoint({ admin: true, input: byId.extend({ status: z.enum(["active", "suspended"]) }), run: (i, v) => admin.setUserStatus(v.userId, i.id, i.status) }),
  "admin.grant": endpoint({ admin: true, input: byId.extend({ bucket: z.enum(["application_packs", "emails", "contact_lookups", "ai_documents"]), amount: z.number().int().min(1).max(1000), reason: line(200), key: id }), run: (i, v) => admin.grantCredits(v.userId, i.id, i.bucket, i.amount, i.reason, i.key) }),
  "admin.plan": endpoint({ admin: true, input: z.object({ id: line(40), name: line(80), description: text(300), priceMinor: z.number().int().min(0).max(100_000_000), active: z.boolean(), allowances: z.object({ application_packs: z.number().int().min(0), emails: z.number().int().min(0), contact_lookups: z.number().int().min(0), ai_documents: z.number().int().min(0) }) }), run: ({ id: x, ...i }, v) => billing.savePlan(v.userId, x, i) }),
  "admin.provider": endpoint({ admin: true, input: z.object({ id: line(40), enabled: z.boolean(), costMicros: z.number().int().min(0).max(1e9) }), run: ({ id: x, ...i }, v) => admin.setProvider(v.userId, x, i) }),
  "admin.source": endpoint({ admin: true, input: z.object({ id: z.enum(jobs.SOURCE_IDS), enabled: z.boolean() }), run: (i, v) => admin.setSource(v.userId, i.id, i.enabled) }),
  "admin.addBoard": endpoint({ admin: true, input: z.object({ sourceId: z.enum(["greenhouse", "lever", "ashby"]), token: z.string().regex(/^[\w.-]{1,100}$/), company: line(200), domain: z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/).nullable() }), work: "now", run: (i, v) => admin.addBoard(v.userId, i) }),
  "admin.board": endpoint({ admin: true, input: byId.extend({ enabled: z.boolean() }), run: (i, v) => admin.setBoard(v.userId, i.id, i.enabled) }),
  "admin.employerKey": endpoint({ admin: true, input: z.object({ sourceId: z.enum(["greenhouse", "lever"]), board: line(100), key: line(500), authorisedBy: line(200) }), run: (i, v) => submission.setEmployerKey(v.userId, i) }),
  "admin.setting": endpoint({ admin: true, input: z.object({ key: line(80), value: z.union([z.number(), z.boolean()]) }), run: (i, v) => admin.setSetting(v.userId, i.key, i.value) }),
  "admin.retry": endpoint({ admin: true, work: "now", input: byId, run: (i, v) => admin.retryDead(v.userId, i.id) }),
  "admin.sync": endpoint({ admin: true, work: "now", limit: [6, 600], input: none, run: () => admin.syncNow() }),
};
export type Api = typeof api;
