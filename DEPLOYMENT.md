# Putting it online

A trial copy was put online with the short way below on 30 December 2026. Steps 3 to 5 haven't been tried yet.

## The short way

`npm run go-online` does steps 1 and 2 below, apart from creating the projects and the Supabase Auth settings. First create a Supabase project and a Vercel project, then make a file called `.env.online`:

```
VERCEL_TEAM=your-team
VERCEL_PROJECT=your-project
SUPABASE_REF=your-project-ref
SUPABASE_REGION=ap-south-1
APP_URL=https://your-project.vercel.app
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

It asks for the database password and the secret key. If you would rather see what you paste, add them to the file yourself as `DATABASE_PASSWORD=` and `SUPABASE_SECRET_KEY=`. It then keeps the connection details and the keys it makes in the same file. **Keep that file private, and keep a copy of `ENCRYPTION_KEY`.** You can run it again at any time to deploy a new version.

It sends Vercel a fixed list of files, set in `scripts/go-online.ts`. **If you run `vercel` yourself, keep `.vercelignore`:** the tool doesn't follow `.gitignore`, and without that file it would upload your local database and secrets.

The main address is open to everyone, even though Vercel protects the longer address of each deployment.

## 1. Database and sign-in

1. Create a Supabase project, in the region nearest your users.
2. Collect the values listed in [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md).
3. With `DATABASE_URL` set to the **direct or session** connection, apply the migrations:

```powershell
npm run db:migrate
```

This also makes the private `documents` bucket.

4. Set the site address, redirect address and SMTP server in Supabase Auth. Until you do, confirmation links lead to `localhost`, and Supabase sends email only to members of your own team.

## 2. The site, on Vercel

1. Import the repository. The framework is detected as Next.js.
2. Choose the function region nearest the database.
3. Add the environment variables. `DATABASE_URL` should now be the **transaction pooler** address. Mark the secret ones as sensitive.
4. Deploy, then open `/api/health`. It should answer without an error.

`vercel.json` contains the schedule that runs background work every 15 minutes. Vercel sends `CRON_SECRET` with it. Actions people take start their own work at once, so the schedule is for retries, refreshes and reminders. On a paid plan you can run it more often.

Preview deployments should have their own Supabase project. Otherwise they work on real people's data.

## 3. First administrator

Sign up on the site. Then, with `.env.local` pointing at the live database:

```powershell
npm run admin:grant -- you@example.com
```

## 4. Services

Add each service's keys to `.env.online`, using the names in [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md), run `npm run go-online` again, and check it under Admin, Providers. For payments, save the Pro plan once under Admin, Plans and payments.

## 5. Extension

Build it with the live `APP_URL` and publish it on the Chrome Web Store. Then put its ID in `EXTENSION_ID` and redeploy.

## Hosting somewhere else

Any host with Node.js 22 or later works: `npm run build`, then `npm start`. Run `npm run worker` as a second process in place of the schedule. Several workers can run side by side. The proxy in front must set `x-real-ip` itself, because the sign-in limits rely on it.

## Before you open the doors

- [ ] Privacy and terms pages completed with your legal details, and reviewed
- [ ] One real run of each service, with test keys where they exist
- [ ] A real email sent to yourself, and its opt-out link used
- [ ] A test payment, a cancellation and a webhook, in Razorpay's test mode
- [ ] Google's verification of the Gmail permission
- [ ] Permission for how you use each job source and contact service
- [ ] CAPTCHA on
- [ ] Supabase backups on, and one restore tried
- [ ] `ENCRYPTION_KEY` stored somewhere safe
- [ ] Something watching `/api/health`, and someone reading Admin, Logs

## Updating and going back

Apply new migrations first, then deploy. Write migrations so that the version already running still works. To go back, promote the previous Vercel deployment. Migrations have no automatic undo.
