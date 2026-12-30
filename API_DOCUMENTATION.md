# API

This API serves the site and its extension. It isn't a public API: there are no API keys for outside developers.

## RPC calls

```
POST /api/rpc/{name}
Content-Type: application/json
```

The body is a JSON object with the fields listed below, up to 1 MB. The person must be signed in (Supabase session cookies), and the request must come from the site's own address. In the code, use `rpc(name, input)` from `src/lib/rpc.ts`: names, inputs and results are typed.

A success looks like `{ "data": … }`. A failure looks like this:

```json
{ "error": { "code": "slow_down", "message": "A sentence that can be shown to the person.", "requestId": "…" } }
```

| Status | Usual code | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | A field is wrong. `detail` says which |
| 401 | `signed_out` | No session |
| 402 | `out_of_credits` | The plan's allowance is used up |
| 403 | `bad_origin`, `account_suspended` | Wrong site, or a suspended account |
| 404 | `not_found` | Missing, or belongs to someone else. Admin calls answer this to everyone else |
| 409 | varies | It changed in the meantime, or already exists |
| 422 | `ai_declined` | Claude declined to write it |
| 429 | `slow_down` | Too many requests |
| 451 | `opted_out` | The person asked not to be contacted |
| 500 | `internal` | Our fault. Details are only in the log, under `requestId` |
| 502 | `provider_error` | An outside service failed |

In the tables, `?` marks an optional field. Limits are per person.

### You

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `profile.save` | Any of: `full_name`, `contact_email`, `phone`, `country`, `city`, `headline`, `summary`, `linkedin_url`, `github_url`, `portfolio_url`, `notice_period_days`, `available_from`, `work_authorization` | Saves the profile | 120 a minute |
| `preferences.save` | Any of: `roles`, `industries`, `companies`, `countries`, `cities`, `workplace_types`, `employment_types`, `experience_level`, `years_experience`, `salary_min`, `salary_currency`, `needs_visa_sponsorship`, `startup_friendly`, `daily_email_limit` | Saves what the person is looking for | 120 a minute |
| `profile.finish` | None | Ends the welcome steps | 120 a minute |
| `theme.set` | `theme: light, dark, system` | Light, dark or system | 120 a minute |
| `github.start` | None | Starts proving a GitHub account. Returns `{ code }` to put on the GitHub profile | 20 a minute |
| `github.finish` | None | Checks that the code is there | 20 a minute |
| `github.import` | None | Adds repositories as claims to confirm. Returns `{ added, found }` | 20 a minute |
| `claims.add` | `kind: education, experience, internship, project, certification, skill, achievement`<br>`title: string`<br>`description?: string`<br>`data?: object` | Adds a claim. Returns its id | 120 a minute |
| `claims.update` | `id: id`<br>`claim: object` | Edits a claim. A checked claim loses that mark if its facts change | 120 a minute |
| `claims.decide` | `ids: list of id (up to 100)`<br>`decision: confirm, reject, needs_evidence, delete` | Confirms, rejects, flags or deletes claims | 120 a minute |
| `evidence.add` | `claimId: id`<br>`type: url, file, note`<br>`title: string`<br>`url?: uri or null`<br>`documentId?: id or null`<br>`note?: string or null` | Attaches a link, file or note to a claim | 120 a minute |
| `evidence.remove` | `id: id` | Removes evidence | 120 a minute |
| `evidence.recheck` | `id: id` | Checks a link again | 20 a minute |
| `documents.delete` | `ids: list of id (up to 100)` | Deletes uploaded files | 120 a minute |
| `notices.list` | None | Recent notifications | 120 a minute |
| `notices.read` | `ids?: list of id (up to 100)` | Marks some or all as read | 120 a minute |
| `stop.set` | `on: boolean` | The person's own emergency stop | 120 a minute |
| `account.delete` | `confirm: "DELETE"` | Deletes the account and its files | 5 an hour |

### Jobs and companies

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `jobs.search` | `source: greenhouse, lever, ashby, remotive, arbeitnow, adzuna, jsearch`<br>`searchId: id`<br>`query: object` | Searches one source. The page calls it once per source, so each reports for itself | 60 in 5 minutes |
| `jobs.save` | `ids: list of id (up to 100)`<br>`saved: boolean` | Saves or unsaves | 120 a minute |
| `jobs.recheck` | `ids: list of id (up to 10)` | Checks now whether vacancies are still open | 20 a minute |
| `jobs.prepare` | `ids: list of id (up to 20)` | Starts application packs. Returns `{ started, skipped }` | 20 a minute |
| `companies.add` | `name: string`<br>`website: string` | Adds a company. Returns its id | 20 a minute |
| `companies.setDomain` | `id: id`<br>`website: string` | Sets or corrects the website | 20 a minute |
| `companies.research` | `ids: list of id (up to 10)` | Queues research | 20 a minute |
| `companies.discover` | `query: string` | Finds companies through Hunter | 30 in 5 minutes |
| `companies.findDomain` | `id: id` | Finds a company's website through Hunter | 30 in 5 minutes |

### Contacts

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `contacts.find` | `companyId: id`<br>`jobId?: id`<br>`family?: engineering, ai, data, marketing, design, sales, product, operations, finance, people, general` | Finds likely decision-makers for a role | 30 in 5 minutes |
| `contacts.findAcross` | `companyIds: list of id (up to 20)`<br>`family: engineering, ai, data, marketing, design, sales, product, operations, finance, people, general` | The same, for several companies | 30 in 5 minutes |
| `contacts.findEmail` | `id: id` | Looks for a work address | 30 in 5 minutes |
| `contacts.verify` | `emailId: id` | Checks an address | 30 in 5 minutes |
| `contacts.add` | `companyId: id`<br>`name: string`<br>`title: string or null`<br>`email: email or null`<br>`sourceUrl: uri or null` | Adds a person by hand. Returns their id | 120 a minute |
| `contacts.save` | `ids: list of id (up to 100)`<br>`saved: boolean` | Saves or unsaves | 120 a minute |
| `contacts.delete` | `ids: list of id (up to 100)` | Deletes contacts | 120 a minute |
| `contacts.block` | `id: id` | Never write to this person again | 120 a minute |

### Documents

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `resumes.create` | `jobId: id or null`<br>`useClaude: boolean`<br>`template?: classic, modern, compact` | Writes a resume from confirmed claims. Returns `{ id, dropped }`; `dropped` lists lines left out for lack of support | 20 a minute |
| `resumes.save` | `id: id`<br>`title: string`<br>`template: classic, modern, compact`<br>`content: object`<br>`version: integer` | Saves an edit. Returns `{ version }`, or 409 if it was changed elsewhere | 120 a minute |
| `resumes.restore` | `id: id`<br>`version: integer` | Brings back an earlier version | 120 a minute |
| `resumes.duplicate` | `id: id` | Copies a resume. Returns the new id | 120 a minute |
| `resumes.delete` | `ids: list of id (up to 100)` | Deletes resumes | 120 a minute |
| `letters.create` | `jobId: id`<br>`useClaude: boolean` | Writes a letter. Returns `{ id, dropped }` | 20 a minute |
| `letters.save` | `id: id`<br>`title: string`<br>`paragraphs: list of object (up to 12)`<br>`version: integer` | Saves an edit | 120 a minute |
| `letters.delete` | `ids: list of id (up to 100)` | Deletes letters | 120 a minute |
| `portfolio.start` | None | Creates the portfolio from confirmed claims | 120 a minute |
| `portfolio.save` | `slug: string`<br>`template: folio, ledger, studio`<br>`content: object` | Saves the portfolio | 120 a minute |
| `portfolio.publish` | `on: boolean` | Puts it online or takes it down. Returns `{ slug }` | 120 a minute |

### Applications

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `applications.answer` | `applicationId: id`<br>`answerId: id`<br>`value: string or null` | Answers a question on the employer's form | 120 a minute |
| `applications.edit` | `id: id`<br>`resumeId?: id`<br>`letterId?: id or null`<br>`contactId?: id or null`<br>`includePortfolio?: boolean` | Changes which documents and contact are used | 120 a minute |
| `applications.approve` | `id: id`<br>`hash: string` | Approves exactly what was shown. `hash` must match the current pack. Returns `{ approvalId, undoUntil }` | 120 a minute |
| `applications.undo` | `id: id` | Takes back an approval in time | 120 a minute |
| `applications.skip` | `id: id` | Decides not to apply | 120 a minute |
| `applications.submit` | `id: id`<br>`method: employer_api, extension, manual` | Starts sending an approved pack. Returns `{ submissionId, url }` | 20 a minute |
| `applications.outcome` | `submissionId: id`<br>`applied: boolean`<br>`detail?: string` | The person says whether they applied | 120 a minute |
| `applications.status` | `ids: list of id (up to 100)`<br>`status: saved, preparing, ready_for_review, approved, submitted, confirmation_pending, application_failed, interview, rejected, offer, withdrawn`<br>`note?: string` | Moves applications along. `submitted` is refused without a confirmed submission | 120 a minute |
| `applications.note` | `id: id`<br>`body: string` | Adds a note | 120 a minute |
| `applications.delete` | `ids: list of id (up to 100)` | Deletes applications. Returns how many | 120 a minute |
| `extension.pair` | None | Makes a pairing token, shown once. Returns `{ token, expiresAt }` | 10 an hour |
| `extension.revoke` | None | Disconnects the extension | 120 a minute |

### Email

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `gmail.disconnect` | None | Disconnects Gmail and forgets the tokens | 120 a minute |
| `email.draft` | `contactEmailId: id`<br>`jobId?: id or null`<br>`applicationId?: id or null`<br>`useClaude: boolean` | Writes an email draft. Returns its id | 20 a minute |
| `email.save` | `id: id`<br>`subject: string`<br>`body: string`<br>`attachResumeId: id or null`<br>`attachLetterId: id or null` | Saves a draft | 120 a minute |
| `email.send` | `id: id`<br>`hash: string` | Approves and sends after the undo window. `hash` must match the draft. Returns `{ undoUntil }` | 20 a minute |
| `email.undo` | `id: id` | Stops it in time | 120 a minute |
| `email.delete` | `ids: list of id (up to 100)` | Deletes drafts | 120 a minute |
| `email.settle` | `id: id`<br>`wasSent: boolean` | The person says whether an email of unknown fate went out | 120 a minute |
| `email.replied` | `id: id` | Records a reply | 120 a minute |
| `followups.draft` | `id: id` | Drafts a follow-up. Returns the draft's id. Nothing is sent | 120 a minute |
| `followups.move` | `id: id`<br>`dueAt?: date-time`<br>`cancel?: boolean` | Changes the date, or cancels | 120 a minute |

### Interviews

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `interviews.start` | `applicationId: id` | Creates an interview. Returns its id | 120 a minute |
| `interviews.save` | `id: id`<br>`scheduledAt: date-time or null`<br>`durationMinutes: integer`<br>`location: string or null`<br>`notes: string or null`<br>`status: preparing, scheduled, completed, cancelled` | Saves its details | 120 a minute |
| `interviews.prepare` | `id: id`<br>`useClaude: boolean` | Builds likely questions and preparation notes | 20 a minute |
| `interviews.practise` | `id: id`<br>`question: string`<br>`answer: string`<br>`useClaude: boolean` | Saves an answer and gives feedback | 20 a minute |

### Billing

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `billing.budget` | `dollars: number` | Monthly limit on what outside services may cost, in US dollars | 120 a minute |
| `billing.checkout` | `planId: string` | Starts a Razorpay subscription | 10 in 10 minutes |
| `billing.confirm` | `paymentId: string`<br>`subscriptionId: string`<br>`signature: string` | Checks Razorpay's signature, then asks Razorpay for the true status | 10 in 10 minutes |
| `billing.cancel` | None | Cancels at the end of the period | 120 a minute |

### Admin

| Call | Input | What it does | Limit |
| --- | --- | --- | --- |
| `admin.userStatus` | `id: id`<br>`status: active, suspended` | Suspends or restores someone | 120 a minute |
| `admin.grant` | `id: id`<br>`bucket: application_packs, emails, contact_lookups, ai_documents`<br>`amount: integer`<br>`reason: string`<br>`key: id` | Gives credits. The same `key` never grants twice | 120 a minute |
| `admin.plan` | `id: string`<br>`name: string`<br>`description: string`<br>`priceMinor: integer`<br>`active: boolean`<br>`allowances: object` | Edits a plan | 120 a minute |
| `admin.provider` | `id: string`<br>`enabled: boolean`<br>`costMicros: integer` | Switches a paid service on or off and sets its cost per call | 120 a minute |
| `admin.source` | `id: greenhouse, lever, ashby, remotive, arbeitnow, adzuna, jsearch`<br>`enabled: boolean` | Switches a job source on or off | 120 a minute |
| `admin.addBoard` | `sourceId: greenhouse, lever, ashby`<br>`token: string`<br>`company: string`<br>`domain: string or null` | Adds an employer's job board after checking it answers | 120 a minute |
| `admin.board` | `id: id`<br>`enabled: boolean` | Switches a board on or off | 120 a minute |
| `admin.employerKey` | `sourceId: greenhouse, lever`<br>`board: string`<br>`key: string`<br>`authorisedBy: string` | Stores an API key an employer has issued, encrypted | 120 a minute |
| `admin.setting` | `key: string`<br>`value: number,boolean` | Changes a site setting | 120 a minute |
| `admin.retry` | `id: id` | Retries a dead background job | 120 a minute |
| `admin.sync` | None | Refreshes all boards now | 6 in 10 minutes |

## Other routes

| Route | Who may call it | What it does |
| --- | --- | --- |
| `POST /api/documents` | Signed in | Uploads a file as form data: `kind` and `file`, up to 4 MB. Returns `{ id }` |
| `GET /api/documents/{id}` | Its owner | The file |
| `GET /api/export/resume/{id}` | Its owner | PDF, or Word with `?format=docx`. `&inline` shows the PDF in the browser |
| `GET /api/export/letter/{id}` | Its owner | The same, for a letter |
| `GET /api/export/interview/{id}` | Its owner | Calendar file |
| `GET /api/export/account/me` | Signed in | Everything we hold on the person, as JSON |
| `GET /api/oauth/google/start` | Signed in | Sends the person to Google to connect Gmail |
| `GET /api/oauth/google/callback` | Signed in | Where Google returns them |
| `POST /api/webhooks/razorpay` | Razorpay | Needs a valid `x-razorpay-signature`. Repeated events do nothing |
| `GET /api/cron/tick` | The schedule | Needs `Authorization: Bearer <CRON_SECRET>`. Runs waiting jobs |
| `GET /api/health` | Anyone | Whether the app can reach its database |
| `GET /p/{slug}` | Anyone | A published portfolio |
| `GET /u/{token}` | Anyone with the link | Lets someone who got an email opt out |

## Extension

`POST /api/ext/{action}` with `Authorization: Bearer <pairing token>`. Tokens last 90 days, and requests from ordinary web pages are refused. The limit is 120 calls a minute.

| Action | Input | Returns |
| --- | --- | --- |
| `lookup` | `url` of the open application form | The approved application for that page, if there is one |
| `file` | `submissionId`, `kind`: `resume` or `cover_letter` | The approved file |
| `event` | `submissionId`, `type`: `form_opened`, `form_filled`, `submit_pressed`, `confirmed` or `failed`, `url`, `detail?`, `filled?` | Nothing. Only `confirmed` can make an application count as submitted |
