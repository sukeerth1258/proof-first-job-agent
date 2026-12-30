# Progress

Last updated 30 December 2026.

**Every screen and server feature in the plan is built. A trial copy is online at https://proof-first-trial.vercel.app, but nobody has signed in there yet, and no paid service has been used for real.**

## Where each part stands

"Stand-in" means our own imitation of a service, answering the way its documentation says.

| Part | Built | Tested |
| --- | --- | --- |
| Sign up, sign in, password reset | Yes | Browser. Supabase itself is a stand-in |
| Profile, preferences, welcome steps | Yes | Browser |
| Proof vault, resume upload | Yes | Browser. Claude is a stand-in |
| LinkedIn and GitHub import, evidence checks | Yes | **No automated tests** |
| Job search | Yes | Browser, and **live** with Greenhouse, Lever, Ashby, Remotive and Arbeitnow. Adzuna and JSearch never live |
| Job checks and matching | Yes | Unit, database and browser |
| Company research | Yes | Browser, and **live** on company sites and Wikidata |
| Contacts, finding and checking addresses | Yes | Browser. Hunter is a stand-in. Apollo and Snov.io barely exercised |
| Resumes and letters, PDF and Word | Yes | Browser. Claude is a stand-in |
| Portfolio | Yes | Database and browser |
| Application packs, approvals, undo | Yes | Database and browser |
| Submitting by hand | Yes | Browser |
| Submitting with the extension | Yes | **Live** form filling on one Greenhouse, one Lever and one Ashby form. Nothing was ever submitted |
| Submitting through an employer's API | Yes | Stand-in only |
| Email through Gmail, opt-out page | Yes | Database and browser. Gmail is a stand-in |
| Follow-ups, tracker, interviews | Yes | Browser |
| Plans, credits, payments | Yes | Database and browser. Razorpay is a stand-in |
| Admin | Yes | Browser |
| Background work | Yes | Database tests, and the worker run by hand |

## Last full check, 30 December 2026

- **Unit and database tests:** 187 passed.
- **Browser tests:** 113 passed in one run on the production build, plus 11 sign-ins. 62 of them open every page and state in both themes at laptop, tablet and phone width. They look for errors, sideways scrolling and accessibility faults (WCAG 2.2 AA rules).
- **Type checks, lint and production build:** clean.

All of these use made-up data and stand-ins for outside services.

Earlier runs that day had failures. Each was traced to the test's own timing, using the recorded trace or the database, and the test was corrected.

## The trial copy online

It runs on Vercel and a real Supabase project, both on free plans in Mumbai.

Working there:

- Public pages, redirects for signed-out visitors, security headers, and refusal of unsigned or cross-site requests.
- The real database: 52 tables, all with row level security, and no access through Supabase's public address.
- Background work: 24 employer boards read in 29 seconds, storing 5,188 vacancies without errors. Vercel's own schedule has since started it by itself.

Two faults showed up only there, and are fixed:

- Database connections to another computer weren't encrypted.
- With several queries at once, Supabase's transaction pooler lost some and the page or job froze. The driver now waits for each answer on a connection before sending the next (`max_pipeline: 1` in `src/server/db.ts`).

## Not verified

- **On the trial copy:** signing up and everything after it, and file storage.
- **Every service that needs a key:** Claude, Hunter, Apollo, Snov.io, Adzuna, JSearch, Gmail, Razorpay and employers' APIs.
- **JSearch's reply fields and Greenhouse's reply to a successful application.** Their documentation doesn't settle these. For Greenhouse, any success code counts as accepted.
- **In the extension:** attaching files, hold-to-send, noticing the confirmation page. A fix to how phone numbers are compared wasn't run again on a live form.
- **Stopping the worker cleanly** on Windows.
- Speed under load, screen readers, and browsers other than Chromium.

## Blocked until you supply something

| Needed | For |
| --- | --- |
| Site and redirect addresses in Supabase Auth | Signing up on the trial copy |
| Credit on the Claude account. The key is set and accepted | Tailored writing, reading resumes, interview feedback |
| `HUNTER_API_KEY` | Finding and checking work addresses |
| Google OAuth client, and Google's verification | Sending email |
| Razorpay account | Payments |
| Adzuna and JSearch keys | More job sources |
| Your legal details | Privacy and terms pages |
| A key issued by an employer | Submitting through that employer's API |

[ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md) says where each comes from.

## Known limits

- Looking for contacts and checking addresses happen when the person asks, not as background jobs. Each one can cost money, so nothing is looked up unasked.
- Proof and supporting files are shown with an application pack. They aren't attached to an employer's form automatically.
- Supabase's free plan holds 500 MB. The first refresh of all boards took the database to 98 MB.
- Replies to emails are marked by hand. The app asks Gmail only for permission to send.
- Names in Devanagari, Tamil and other Indian scripts don't show in PDFs.
- Portfolios live at `/p/your-name`. Using your own domain isn't built.
- While a dialog is open, messages in the corner can be read but not clicked.
- On phones, long resume and letter titles are cut off in the title box.
- Submitting through an employer's API covers Greenhouse and Lever, not Ashby.

## Next, in order

1. Sign up on the trial copy and go through one application there.
2. Try each service once for real, starting with Claude and Gmail.
3. Automated tests for the imports, evidence checks and the rest of the extension.
4. Legal pages and Google's verification.
