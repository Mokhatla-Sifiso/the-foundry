This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## The project

The site runs on [Vercel](https://vercel.com) and is live at <https://www.mzwakhemokhatla.co.za>.
The Vercel project is connected to this repository.

- **Host:** Vercel. It deploys `main` to the live address after every merge.
- **Preview:** the deployment Vercel builds for a pull request. A preview is not public: it opens
  only after signing in to Vercel.
- **Kind of project:** not yet decided (a web front end on a host, a service, a service with a
  database, or a container).

## The pipeline

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`, with the Node.js
version named in `.nvmrc`. The rule of the project is that a pull request is not merged until every
check has passed on its latest commit. A rule on `main` enforces it: a change goes in through a pull
request, with the checks it names passed on a branch that is up to date, and `main` cannot be
force-pushed or deleted. Each check fails when:

- **Install** (`npm ci`): `package.json` and the lock file do not agree.
- **Type-check** (`npx tsc --noEmit`): there is a type error.
- **Lint** (`npm run lint`): ESLint reports an error or a warning.
- **Format check** (`npm run format:check`): a file the command covers is not formatted.
- **Tests** (`npm run test:coverage`): a test fails, or coverage of `src/lib/` or `src/hooks/` is
  below 80% of lines, statements and functions, or below 70% of branches.
- **Build** (`npm run build`): the production build fails.
- **Browser tests** (`npm run e2e`): in Chromium, WebKit, Firefox or a phone size, the gate, the
  front page, guest, recruiter, executive or a legal page has a wrong status, no main heading, a
  console error, a serious accessibility fault or a keyboard stop that does not show. The rule and
  element pairs in `LEFT_OUT` in `e2e/pages.spec.ts` are not judged, so a pass does not mean that a
  page has no accessibility fault. The host's speed script is answered empty, and `e2e/serve.mjs`
  serves the build over https with a certificate made for the run. No form is sent and no setting
  is read: run `npm run build` first, and `npx playwright install` once.
- **Page speed** (`npm run lighthouse`, after `npm run build`): a limit in `lighthouserc.cjs` for
  the gate, the front page or the terms page is missed; the reports are kept with the run for 7 days.
- **Pull request shape** (on pull requests only): the title is not a conventional one, or the pull
  request adds and removes more than 400 lines. The `package-lock.json` in the top folder is not
  counted, and the log names it.
- **Dependency audit:** the audit of the packages the live site ships with reports an advisory
  rated high or critical, or could not be asked or read. It covers the packages the live site
  ships with. Packages used only to build or test the site are not covered. It reads the
  advisories that `npm audit` knows of, so a passed audit does not mean that no weakness is known.
  An advisory published by others can fail its next run although nothing in the project has changed.
- **Migration check** (`.github/scripts/migration-check.mjs`): on an empty PostgreSQL 17.12 made for
  the run and thrown away after it, a database migration or its `down.sql` does not work, a
  migration changes or removes what was there without an approval, or `prisma/schema.prisma` is not
  shown to agree with the migrations. It uses made-up rows only and never the live database, whose
  version is not known to be the same.
- **Secret scan** (`.github/workflows/secret-scan.yml`, called by `ci.yml`): something that looks
  like a secret is found in the text files of the commits of the change. Before it reads them,
  every run proves that the scanner, with its built-in rules, catches a made-up key in the form of
  a GitHub token; a run that cannot prove it is refused as well.
- **Static analysis** (`.github/workflows/static-analysis.yml`, called by `ci.yml`): the code holds a
  fault that one of the tool's error-level security rules names, or the reading is not complete.
  Every run first proves that a seeded fault is found and that the same file without it passes.

The secret scan reads the text files of the commits of a change and nothing older: it does not
scan the history of the project. It does not read `package-lock.json`, `node_modules`, pictures,
fonts, PDF and office files, any other file git treats as binary, commit messages or the text of
pull requests. For a finding, the log names the rule, file, line and commit, and leaves out the
value found in the file.

Static analysis reads the code of the project as it stands in the change. It does not follow data
from one file to another. For a finding, the log names the rule, file and line.

GitHub's own secret scanning and push protection are also switched on for this repository.

## Checks on the machine

Two Git hooks in `.githooks` run on the machine, before code leaves it. They are off until they are
switched on in a copy, with one command:

```bash
git config core.hooksPath .githooks
```

The hooks run from the branch that is checked out, whatever that branch holds. Do not check out a
branch from outside this repository in a copy where they are switched on. Read it on GitHub first.

- **On a commit:** the first line of the message follows the rule for the title of a pull request.
  A merge keeps the message Git writes.
- **On a push:** the same rule is read for every commit that no remote holds yet, merges aside.
  Then `npm run typecheck` and `npm run test` run, on the commit that is checked out. Earlier
  commits of the push are not type-checked or tested. The push stops if anything fails, if a pushed
  commit is not the one checked out, if the folder differs from the commit, or if the copy holds
  `.env.local` or another `.env` file besides `.env.example`, in any letter case.

A file that Git ignores does not count as a difference: a commit that needs one passes here and
fails in the pipeline. Installed packages are not compared with the commit either. Both hooks can be
passed by with Git's `--no-verify`. The pipeline runs its checks either way.

## How a change reaches the live site

There is no separate release step: every merge to `main` is deployed. Of the steps below, GitHub
enforces the pull request and its checks, not the security approval.

1. A change is made on a short-lived branch and opened as a pull request against `main`. By the
   project's rule nothing is pushed to `main` directly.
2. The pipeline runs on the pull request, and Vercel builds its preview.
3. The pull request is merged by squashing, once every check has passed on its latest commit and
   its description records a security approval for that commit.
4. Vercel builds the new commit on `main` and puts it on the live address. It does not wait for the
   pipeline's run on `main`.
5. The pipeline runs again on `main`. After the deployment the DevOps engineer reads the live site
   by hand, with `GET` requests only and nothing submitted, and checks at `/api/version` that the
   live site runs the merged commit.
6. When Vercel reports the deployment as live, `.github/workflows/smoke.yml` reads the live site by
   itself, with `GET` requests only and no secret. It fails when the live site does not run the
   newest commit on `main`, or when a page, the gate, a security header or the font is not as
   expected. A failed run is red under Actions, "Smoke test"; it changes nothing and rolls nothing
   back. A run marked as skipped has read nothing. Somebody who can write to the repository can
   also start it there by hand, and switch it off with "Disable workflow".

The next change is merged after the run on `main` and the smoke test have passed and the live site
has been read.

Before an update of `next`, `react` or `react-dom` is merged, the site is also walked in a browser
on a local build, and its scroll positions are compared with the version before: links home, Back,
Forward and links within a page, at two screen sizes.

## Releases

A release gives the site a version number and a public change log. It is separate from going live:
every merge is live already, and a release is made when there is something worth naming.

`.github/workflows/release.yml` runs at every push to `main` and keeps one release pull request. It
reads the titles merged since the last release: a `fix` raises the last number of the version, a
`feat` the middle one and a breaking change the first. The change log lists `feat`, `fix`, `perf`
and `revert`; the other types are left out and open no release alone. Nobody types a version. The
list begins after the commit named in `release-please-config.json`, and the version stands in
`.release-please-manifest.json`. The job uses GitHub's built-in token and merges nothing.

To make a release:

1. Nothing else is merged until the release is. Its pull request may change `package.json`,
   `package-lock.json`, `.release-please-manifest.json` and `CHANGELOG.md`, and no other file.
2. The checks do not start by themselves on a pull request the job opened. Somebody closes and
   reopens it once. Missing or skipped checks never count as passed.
3. The change log is read whole, and the security approval is added as the last line of the
   description. The job removes that line when it writes the text again.
4. When every check has passed on the latest commit, it is squashed like any other change. The job
   then makes the tag and the release.

So the title of every pull request is written as a line of the public change log. In the text of a
merge no line begins like a title, `Release-As:` is not used, and `BREAKING CHANGE:` only when it is
meant.

## Package updates

`.github/dependabot.yml` asks GitHub's Dependabot to propose updates once a week, on Monday at
06:00 South African time: of the npm packages, and of the GitHub Actions the pipeline uses. Minor
and patch updates of npm packages come together in one pull request, except that `next` and the
`better-auth` packages each come alone and the Prisma packages come together. A new major version
of an npm package is not proposed as a routine update. At most two such routine pull requests are
open at once for the packages and one for the pipeline. The file groups security corrections apart
from these: one group for the packages and one for the pipeline.

None of these pull requests is merged as it stands. The team makes the update in a pull request of
its own, which gets its preview and every check, and Dependabot's is then closed.

Dependabot's own pull requests get no preview, so they do not meet this project's rule that a
change is checked on its preview.

The DevOps engineer deals with each within 7 days of its opening when it corrects a security
advisory, and within 30 days otherwise: either the team's own pull request is merged, or
Dependabot's is closed with the reason.

## Rollback

Not yet tried on this project.

The DevOps engineer who owns the hosting connection carries out both steps.

Before every merge, the deployment that is live at that moment is written down as the one to go
back to, and Vercel's own record is read to confirm it. The new deployment and the live site are
read within 15 minutes of the deployment going live.

1. **Put the earlier deployment back on the live address.** On the project's overview in Vercel,
   select **Instant Rollback** on the Production Deployment tile, choose the deployment, and
   **Confirm Rollback**; or run `vercel rollback <deployment-url>`. On the plan this project is on,
   only the deployment that was live immediately before can be chosen. Environment variables
   changed since that deployment was built are not applied to it. A rollback changes the code that
   is live, not the database.
2. **Restore normal service.** After a rollback Vercel stops putting new merges on the live address.
   When the fault has been corrected on `main`, promote the corrected deployment: select **Manage**
   on the Production Deployment tile, choose it, and **Confirm**; or run
   `vercel promote <deployment-url>`. New merges then go live by themselves again.

A rollback also takes back every correction made since that deployment, security corrections
included. The DevSecOps manager is told before it is made, or at once after it when the site is
down.

Where the fault is older than the deployment before, it is undone by a pull request that reverts
it, merged like any other change.

## Exceptions

No exception to these rules is recorded for this project. An exception is written here with its
reason and the name of the founder, Mzwakhe Mokhatla, who allowed it.

## Custom domain (v1 launch)

The canonical URL used by `sitemap.xml`, `robots.txt`, OG metadata, the
JSON-LD schema and email links comes from one place: `src/lib/site-url.ts`.

1. Production (`VERCEL_ENV=production`): always `https://www.mzwakhemokhatla.co.za`.
   Page requests that reach a `*.vercel.app` production host are redirected there (308).
2. `NEXT_PUBLIC_SITE_URL` (local builds).
3. `VERCEL_URL` (preview deployments).
4. `http://localhost:3000` for local dev.

### Launch checklist

1. Buy + add the domain in **Vercel → Settings → Domains**.
2. Add the suggested A / CNAME records at the registrar (Vercel shows the
   exact values). Wait for verification.
3. In **Vercel → Settings → Environment Variables**, set:
   - `NEXT_PUBLIC_SITE_URL` = `https://your-domain` (all environments).
   - `BETTER_AUTH_URL` = the same value (production only).
4. Update `RESEND_FROM` to a sender on your verified domain.
5. Redeploy. Visit `/sitemap.xml` and `/robots.txt`. They should now
   reference the custom domain.

## Visitor analytics (optional, consent-gated)

Daily visitors and page views run on Google Analytics 4, gated behind the
cookie banner. It is off until you supply a Measurement ID: no script, no
cookies, and the CSP stays fully locked down. Leave `NEXT_PUBLIC_GA_MEASUREMENT_ID`
blank to keep it off.

1. In **Google Analytics → Admin → Data streams**, create a Web stream for the
   domain and copy the **Measurement ID** (`G-XXXXXXXXXX`).
2. In **Vercel → Settings → Environment Variables**, set
   `NEXT_PUBLIC_GA_MEASUREMENT_ID` = that ID (all environments), then redeploy.
3. GA now loads **only** for visitors who accept the "Analytics" cookie
   category. Withdrawing consent disables it and clears its cookies. Read the
   numbers in the GA dashboard (Reports → Realtime / Engagement → Pages).
4. GA and Speed Insights are given a page's origin and path, so `utm_` marks in a
   link do not show up there. GA counts a visit that begins on one of the two
   launch update pages from the next page that is loaded whole.

To verify: set the ID, open the site and click **Accept all**. A `_ga` cookie
appears and the visit shows up in GA Realtime within a few seconds.

## Launch updates (the upgrades gate)

"Notify me when the updates are done" stores sign-ups in Neon and emails through Resend. Before
it works in production:

1. Apply the `update_subscriber` migration with [the runbook](docs/runbooks/prisma-migrations.md).
2. In **Vercel → Settings → Environment Variables**, set `CRON_SECRET` for Production (letters
   and digits, 16 or more), then redeploy. The daily cron in `vercel.json` sends it to
   `/api/updates/purge`, which deletes sign-ups left unconfirmed for 7 days, as the privacy
   policy promises.
3. Check that `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or the `KV_REST_API_*`
   pair) are set, or the forms fall back to a weaker limit kept in server memory.

## Recruiter auth setup

The `/recruiter` flow is wired to BetterAuth + Prisma + Neon Postgres + Resend.

1. Copy `.env.example` to `.env.local` and fill in:
   - **DATABASE_URL** / **DIRECT_URL**: Neon pooled and direct connection strings.
   - **BETTER_AUTH_SECRET**: `openssl rand -base64 32`.
   - **RESEND_API_KEY** + **RESEND_FROM**: verified sender from your Resend domain.
   - **RECRUITER_BYPASS_EMAILS** + **RECRUITER_BYPASS_UNTIL**: a time-boxed escape from the
     work-email check, for walking the journey with a personal address. It expires on
     `RECRUITER_BYPASS_UNTIL` regardless. Leave both blank to keep it off. Never grant admin for
     this: admin skips the CV entitlement and makes every gate untestable.
2. Apply the schema and seed the admin whitelist:
   ```bash
   npx prisma migrate deploy
   npx prisma db seed
   ```
   The schema is versioned in `prisma/migrations`. A database created earlier with `db push` is
   adopted once with a baseline; see [docs/runbooks/prisma-migrations.md](docs/runbooks/prisma-migrations.md).
   `mokhatla.mzwakhe@gmail.com` (Mzwakhe Mokhatla) is seeded as the founding admin.
   Additional admins can be added via `POST /api/admin/whitelist { email, name }`
   from any signed-in admin session.

## Getting Started

Use the Node.js version named in `.nvmrc` and install the packages from the lock file:

```bash
npm ci
```

Then run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result. If you
give the server a host, give `localhost`: a local server started on `127.0.0.1` loops on every
gated page.

You can start editing the page by modifying `src/app/page.tsx`. The page auto-updates as you edit the file.

The site's font is [Onest](https://github.com/googlefonts/onest). Its files are kept in this
repository under `src/app/fonts`, with their licence, and are loaded from
`src/app/fonts/onest.module.css`. No font is downloaded when the site is built.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
