# Testing

| Command | Covers | Outside services |
| --- | --- | --- |
| `npm run typecheck` | Types | None |
| `npm run lint` | Code rules | None |
| `npm test` | Rules, database, server | Stand-ins |
| `npm run test:e2e` | The whole site in a browser | Stand-ins |
| `npm run test:live` | Public job boards and company sites | **Real** |
| `npm run test:live-forms` | The extension on real application forms. Never submits | **Real** |

`npm run check` runs the first three.

## What a pass means

Tests with stand-ins show that our side behaves. **They don't show that a service works.** The stand-ins answer the way each service's documentation says it does. [PROGRESS.md](PROGRESS.md) lists what has met the real thing.

## Unit and database tests

`tests/unit` covers rules such as matching, verification, claim checking and file making. `tests/db` runs the real migrations on PostgreSQL inside the test process, with nothing to install, and checks isolation between people, approvals, double sending, credits, the queue and the HTTP layer.

## Browser tests

Install the browser once:

```powershell
npx playwright install chromium
```

Playwright keeps browsers in your user folder, or inside the project if `PLAYWRIGHT_BROWSERS_PATH` is `0`. Use the same value when installing and when testing.

Then:

```powershell
npm run test:e2e
```

This builds the site and starts it on port 3100 with its own database in `.local-test`, filled with made-up people and jobs. It never touches your own local data. If a test site is already running it is used as it is, so restart it first if tests have already changed its data.

The test browser can't look up any outside name, and the test server's outgoing calls go to `tests/support/outside.mjs`. A mistake can't send anything real.

| File | Covers |
| --- | --- |
| `account` | Sign-up, sign-in, reset, welcome, privacy between accounts |
| `research` | Searching, checking, saving, companies, contacts |
| `write` | Claims, uploads, resumes, letters, portfolio |
| `apply` | Preparing, approving, undoing, submitting |
| `email` | Connecting Gmail, sending, undo, duplicates, opting out |
| `track` | Tracker, follow-ups, interviews |
| `money` | Plans, checkout, signatures, budget |
| `settings` | Theme, extension pairing, export, deletion |
| `admin` | Access, suspending, credits, sources, retries |
| `screens` | 62 pages and states, in both themes, at laptop, tablet and phone width: errors, sideways scrolling, headings, WCAG 2.2 AA rules |

For one file, with the site already up:

```powershell
npx playwright test money
```

Some tests change data that later tests in the same file rely on, so run whole files.

## Not covered by automated tests

- LinkedIn and GitHub imports, and evidence checks
- Contact finding with several providers at once
- In the extension: attaching files, hold-to-send and noticing the confirmation page
- Load and speed
- Screen readers. The automated accessibility rules catch only part of what a person would
