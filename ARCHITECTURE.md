# Architecture

One Next.js application, one PostgreSQL database, a job queue inside that database, and a Chrome extension.

```mermaid
flowchart LR
  B[Browser] -->|pages, RPC| N[Next.js server]
  X[Chrome extension] -->|pairing token| N
  N -->|as the signed-in user, RLS on| D[(PostgreSQL)]
  N --> Q[Job queue in PostgreSQL]
  S[Vercel Schedule or npm run worker] --> Q
  Q --> P[Outside services]
  N --> P
  N --> F[Supabase Auth and Storage]
```

## How an application moves

1. **Discover.** Boards (Greenhouse, Lever, Ashby) and feeds (Remotive, Arbeitnow, Adzuna, JSearch) are searched side by side. Each reports its own result, so one failure doesn't hide the others. Duplicates are merged, keeping every source.
2. **Verify.** Checks on the vacancy and employer give one of seven statuses, with reasons.
3. **Match.** Skills 50, experience 20, location 15, education 8, salary 7. The score is worked out by code, not by AI, and every part is shown.
4. **Research.** The company's own site and Wikidata, then the person most likely to be hiring for that role. Hunter, Apollo and Snov.io can add people and addresses.
5. **Write.** A resume and letter from confirmed claims, with or without Claude. Unsupported lines are dropped and listed.
6. **Approve.** The person sees the whole pack and holds the seal. What they approved is stored with a hash. If anything changes later, the approval no longer counts. There are 10 seconds to undo.
7. **Submit.** Through the employer's API if an employer has given us a key, through the extension on their own form, or by hand on the official page.
8. **Track.** Status history, follow-up reminders and interview preparation.

Email follows the same path: draft, approve, undo window, send through the person's own Gmail.

## Where things are

| Folder | Holds |
| --- | --- |
| `src/app` | Pages and HTTP routes |
| `src/components` | Shared interface parts |
| `src/lib` | Rules with no server access, usable by browser and server: matching, verification, roles, stages |
| `src/server/api` | Every RPC call: its input rules, limits and handler |
| `src/server/services` | What the product does, one file per area |
| `src/server/providers` | One adapter per outside service |
| `src/server/net` | Outgoing requests, including the guarded fetch for web pages |
| `src/server/render` | PDF and Word files |
| `src/server/ai` | The only place that calls Claude |
| `src/server/queue.ts`, `handlers.ts` | Background work |
| `src/worker` | A long-running worker, for hosts other than Vercel |
| `extension` | Chrome extension (Manifest V3) |
| `supabase/migrations` | Database |

## Decisions worth knowing

**The browser never talks to the database.** Supabase's public API roles have no rights on any table. The server switches to a restricted role with the user's ID, so row level security applies to the server's own queries as well.

**"Submitted" is a fact, not a button.** The database refuses that status without a confirmed submission: an accepted API reply, a confirmation page seen by the extension, or the person saying they applied. The page says which.

**Lost contact is its own state.** If Gmail or an employer stops answering mid-send, the result is recorded as unknown. It is never retried automatically, because that could send twice. The person is asked to check.

**Contacts belong to whoever looked them up.** We don't build a shared directory of people out of other customers' lookups.

**Claude gets fenced input.** Adverts, web pages and uploads go in labelled blocks with a random tag. Claude has no tools, so nothing it reads can send, submit or fetch. Its answers must fit a schema, and code then checks them against the claims.

**Spending is reserved first.** Each paid call reserves its cost against the person's own monthly budget before it is made.

## Background work

Jobs are rows in `background_jobs`. A worker claims them with a five-minute lease. A failure is retried after roughly 30 seconds, 2 minutes and 8 minutes, with some variation, and by default gets four attempts. It is then marked dead and listed under Admin, where it can be retried. Adding a job with a key that is already waiting or running does nothing.

| Job | Does |
| --- | --- |
| `sync_all_boards`, `sync_board` | Refresh employers' job boards |
| `recheck_jobs`, `verify_job` | See whether vacancies are still open |
| `dedupe_jobs` | Merge the same vacancy from several sources |
| `research_company` | Read a company's site and Wikidata |
| `extract_document` | Read an uploaded resume or LinkedIn export |
| `prepare_application` | Build the resume, letter and answers |
| `submit_via_api`, `send_email` | Carry out an approval, once |
| `check_evidence` | Check a link supporting a claim |
| `follow_up_reminders` | Remind. Never sends |
| `provider_health` | Free checks on configured services |
| `reconcile` | Settle anything a crash left half done, and return credits |

After an action that queues work, the server starts on it straight away. The schedule picks up whatever is left.

## Adding a provider

Write an adapter in `src/server/providers`, add its settings to `src/server/env.ts` and `.env.example`, and add a row to `provider_configs` in a new migration. Paid calls must go through `metered()` in `src/server/ops.ts`, which checks the budget, the on/off switch and the emergency stop.
