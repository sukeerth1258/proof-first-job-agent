# Security

## Promises, and what keeps them

| Promise | What keeps it |
| --- | --- |
| Nothing is sent without approval | Submissions and emails need an approval row. It stores the exact content and its hash. A later change cancels it |
| Nothing is called submitted unless it was | Database trigger. See [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) |
| Nothing is invented | Claude may use only confirmed claims. Code then checks the text against them, drops lines it can't support and lists them |
| A guessed address is never shown as confirmed | Origin and check result are separate fields, always shown together. Database constraints back this up |
| People can opt out | Every email has a link. The address is stored as a keyed hash and blocked for every user of the site |

## Access

- **Sign-in** is Supabase Auth, with secure cookies. The server checks the session on every page and call. The check in `src/proxy.ts` is a convenience, not the protection.
- **Data** is limited by row level security, even for the server's own queries. Someone else's record answers 404, not 403.
- **Admin** is a role in our own table, given only by `npm run admin:grant`. Admin calls and pages answer 404 to everyone else. Admin actions are recorded.
- **Suspended** accounts can't use the app, and nothing more is sent for them.

## Requests

- Every input is checked on the server with a schema.
- Changes must come from the site's own origin, which stops cross-site requests. There is no cross-origin access, except for our own extension.
- Every signed-in call has a limit per person. Sign-in, sign-up and password reset are limited per address and per account. CAPTCHA (Cloudflare Turnstile) can be switched on.
- The content security policy uses a fresh nonce per request. Pages can't be framed. HTTPS is enforced when `APP_URL` uses it.
- Unexpected errors show a reference number. Details go only to the log.

## Secrets

- Keys are read only on the server. The browser gets three public values: the Supabase address, its publishable key and the Turnstile site key.
- Gmail tokens and employers' API keys are encrypted with AES-256-GCM, and tied to their own row so they can't be swapped.
- Extension tokens are stored as hashes and last 90 days.
- Gmail access is limited to sending. The app can't read anyone's mail, which is why replies are marked by hand.

**If `ENCRYPTION_KEY` is lost or changed,** stored Gmail connections and employer keys stop working and must be entered again. Opt-outs are hashed with the same key, so **old opt-outs would stop matching, and opt-out links in emails already sent would stop working**. Don't change it without a plan to carry them over.

**Database connections** are encrypted whenever the database is on another computer. By default the server's certificate isn't checked. For that, add `sslmode=verify-full` and Supabase's certificate to `DATABASE_URL`.

## Outside content

- **Prompt injection.** Adverts, web pages and uploads are marked as data with a random tag. Claude has no tools, and its answers must fit a schema. At worst, a hostile advert can affect wording, which the person reads before approving.
- **Fetching web pages.** Private and local addresses are refused, checked on the address actually connected to. Size, time and redirects are capped, no credentials are sent, and `robots.txt` is followed.
- **Uploads.** The type is read from the file's bytes, not its name. The limit is 4 MB. Files are private.
- **Webhooks.** Razorpay's signature is checked on the raw body. The true status is then read from Razorpay instead of being trusted from the event.

## What it deliberately doesn't do

- It doesn't get around CAPTCHAs, logins or bot checks. The person completes those.
- It doesn't automate LinkedIn. It reads only the export file LinkedIn gives its members.
- It doesn't send follow-ups by itself.
- It doesn't keep a shared directory of people.

## Emergency stop

Each person can stop everything from the account menu. An administrator can stop submissions, emails and paid lookups for everyone under Admin, Site settings.

## Known gaps

- No outside security review or penetration test has been done.
- Uploads aren't scanned for viruses. They are only ever returned to their owner, or read as text.
- Two-step sign-in isn't built.
- The privacy and terms pages need the owner's legal details and a lawyer's review before launch.
