# Settings and keys

Settings live in `.env.local` on your computer and in the project's environment variables on Vercel. `.env.example` lists them all. Never commit `.env.local`.

`npm run local` writes a working `.env.local` for you if there isn't one. Everything under "Optional services" can be left empty: the matching feature says it isn't switched on.

## Required

| Setting | Where it comes from |
| --- | --- |
| `APP_URL` | The site's address, such as `https://example.com` |
| `DATABASE_URL` | Supabase, Connect. On Vercel, use the transaction pooler (port 6543) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project address |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase, API keys: publishable key |
| `SUPABASE_SECRET_KEY` | Supabase, API keys: secret key. Server only |
| `ENCRYPTION_KEY` | Make one with the command below. Keep a safe copy: see [SECURITY.md](SECURITY.md) |
| `CRON_SECRET` | Any random text of 16 characters or more |

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### Supabase sign-in

In Authentication, URL configuration:

- **Site URL:** the value of `APP_URL`
- **Redirect URLs:** `APP_URL` followed by `/auth/confirm**`

Set up your own SMTP server before launch. Supabase's built-in email is meant for testing.

## Optional services

### Claude: writing, reading resumes, interview feedback

`ANTHROPIC_API_KEY` comes from the Claude Console. `ANTHROPIC_MODEL` is `claude-opus-5-6` unless you change it.

- Claude Opus 5.6 needs 30-day data retention on the Anthropic account. If yours has zero data retention, use `claude-opus-5-5`.
- If the model declines a request, the app lets Anthropic retry it with another Claude model. The model that answered is recorded.

### Hunter, Apollo, Snov.io: finding and checking work addresses

- `HUNTER_API_KEY` is the main one. It finds companies, people and addresses, and checks addresses.
- `APOLLO_API_KEY` and `SNOV_CLIENT_ID` with `SNOV_CLIENT_SECRET` are extra sources.

Check that your plan with each allows this use. Set their cost per call under Admin, Providers, so that budgets are right.

### Gmail: sending email

`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, from a Google Cloud project:

1. Enable the Gmail API.
2. Set up the consent screen with the scopes `openid`, `email` and `gmail.send`.
3. Create an OAuth client of type Web application.
4. Add the redirect address: `APP_URL` followed by `/api/oauth/google/callback`.

Google treats sending as a sensitive permission. Until Google has verified the app, only test users you list can connect, and their connection may expire after a week.

### Adzuna and JSearch: more jobs

`ADZUNA_APP_ID` and `ADZUNA_APP_KEY`; `JSEARCH_API_KEY`, with `JSEARCH_HOST` set to `rapidapi` or `openwebninja` depending on where you bought it.

### Razorpay: subscriptions

`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`. Start with test keys. Add a webhook to `APP_URL` followed by `/api/webhooks/razorpay`, with the subscription events, using the same secret. Subscriptions must be enabled on the Razorpay account.

**Then open Admin, Plans and payments, and save the Pro plan once.** That creates it at Razorpay with the price shown. Until you do, checkout stays closed. Changing a price later creates a new Razorpay plan in the same way.

### Others

| Setting | What it does |
| --- | --- |
| `GITHUB_TOKEN` | Raises GitHub's limit from 60 requests an hour. Needs no permissions |
| `EXTENSION_ID` | The ID Chrome shows for the extension |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | CAPTCHA on the sign-in pages. Turn on CAPTCHA in Supabase Auth with the matching secret |
| `DATABASE_POOL_MAX` | Database connections per server. 5 unless changed |

## Submitting through employers

Greenhouse and Lever accept applications by API only with a key the employer issues. Add one under Admin, Job sources, with the name of the person who authorised it. Without it, applications go through the extension or the official page.

## Chrome extension

Set `APP_URL`, then build it.

```powershell
npm run extension:build
```

In Chrome, open `chrome://extensions`, switch on Developer mode, choose Load unpacked and pick `extension/dist`. Then pair it from Settings in the app. Build it again whenever `APP_URL` changes.
