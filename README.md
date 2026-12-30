# Proof First

A job agent that only says what you can prove. It finds real vacancies, checks them, works out who is hiring, writes a resume, letter and email from things you have confirmed, and sends nothing until you approve it.

> Ten honest applications that reach the right person, instead of 500 that get ignored.

**Status:** every screen is built and tested on one computer. A trial copy is online. The paid services have only been tried against stand-ins. [PROGRESS.md](PROGRESS.md) says exactly what has and hasn't been tested.

## Try it on this computer

You need Node.js 22 or later. You don't need Docker, a Supabase account or any API key.

```powershell
npm install
```

Start the local database and leave it running. The first run also writes `.env.local`.

```powershell
npm run local
```

In a second terminal, start the site, then open http://localhost:3000.

```powershell
npm run dev
```

Sign up with any address. The confirmation email doesn't leave your computer: read it at http://localhost:54321/local/mail.

Without keys you can already search five job sources, check vacancies, research companies, match, write documents from your confirmed claims, prepare applications and track them. [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md) says what each key adds.

To see the site filled with made-up data instead, run `npm run test:site` and open http://localhost:3100. Accounts are listed in `tests/support/accounts.ts`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run local` | Local PostgreSQL, plus a small stand-in for Supabase sign-in and file storage |
| `npm run dev` | The site, for development |
| `npm run build`, `npm start` | Production build, and running it |
| `npm run worker` | Background worker, for running outside Vercel |
| `npm run db:migrate` | Applies new files in `supabase/migrations` |
| `npm run admin:grant -- you@example.com` | Makes someone an administrator (`--revoke` undoes it) |
| `npm run extension:build` | Builds the Chrome extension for the address in `APP_URL` |
| `npm run check` | Type checks, lint and unit tests |
| `npm run test:e2e` | Browser tests, on a separate test site |
| `npm run test:live` | Checks against real public services |

## Documents

- [PROGRESS.md](PROGRESS.md): what is done, tested, blocked and unverified
- [ARCHITECTURE.md](ARCHITECTURE.md): how the parts fit together
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md): tables, rules and access
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md): every call the server accepts
- [SECURITY.md](SECURITY.md): what is protected, and how
- [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md): settings and where to get each key
- [DEPLOYMENT.md](DEPLOYMENT.md): putting it online
- [TESTING.md](TESTING.md): running and writing tests
