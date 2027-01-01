# Next.js + Clerk + Filelayer starter

The repository has a [GitHub Codespace](https://codespaces.new/filelayer/nextjs-clerk-starter) configuration, to try it without installing anything on your machine. You need a GitHub account, and the Codespace runs on that account's Codespaces hours. Inside it, `npm run clerk:init` creates a Clerk development application with no Clerk account: see [Open in a Codespace](#open-in-a-codespace).

A Next.js app where each Clerk organization has its own private files. Members upload and download, share a file with someone outside through a link, take that link back at any time, and admins see which member, or which share link, opened each file.

Files are handled by [Filelayer](https://filelayer.dev), an open-source TypeScript library for your users' files. It is an alpha (`filelayer@1.0.0-alpha.6`): read its [LIMITATIONS.md](https://github.com/filelayer/filelayer/blob/a1-core/packages/a1/LIMITATIONS.md) before you depend on it.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Ffilelayer%2Fnextjs-clerk-starter&env=FILELAYER_API_KEY,NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,CLERK_SECRET_KEY&envDescription=A%20Filelayer%20Managed%20key%20and%20the%20keys%20of%20a%20Clerk%20application%20with%20Organizations%20turned%20on.&envLink=https%3A%2F%2Fgithub.com%2Ffilelayer%2Fnextjs-clerk-starter%23deploy-on-vercel&project-name=filelayer-clerk-starter&repository-name=filelayer-clerk-starter)

## What it does

- Upload from the browser with progress. With Managed or your own bucket the bytes go straight to storage; with the local development folder they go through the app. A file is visible to the whole organization, or only to the person who uploaded it.
- Download through a short-lived URL.
- Share links that expire in 7 days and can be revoked one by one. A revoked link stops working on the next request.
- Trash instead of delete. Moving a file to the trash asks first, because its share links stop working for good.
- A record of access for admins: allowed and refused calls on files, links and uploads, with ids, never file names or contents.

Who is asking always comes from the Clerk session, in `lib/filelayer.ts`: the signed-in user, the active organization and the role in it (`org:admin` is admin, `org:member` is member). Never from the URL, the body or a header.

## Run it

You need Node 22 or later and a Clerk application with Organizations turned on.

```sh
git clone https://github.com/filelayer/nextjs-clerk-starter.git
cd nextjs-clerk-starter
npm install
cp .env.example .env.local
```

Put your Clerk development keys in `.env.local`, then choose where files live.

**Filelayer Managed.** One key, no database or bucket to run. Its Free plan is open; [pricing](https://filelayer.dev/pricing) says what it includes.

```sh
npx filelayer login
npx filelayer projects create --name my-app --region eu   # or us; the region cannot be changed later
npx filelayer keys create <projectId>                     # the id projects create printed; writes FILELAYER_API_KEY to .env, never shows it
npm run dev
```

**Your own Postgres and bucket.** Leave `FILELAYER_API_KEY` empty and set `DATABASE_URL`. For local development, a Postgres in Docker is enough:

```sh
docker run -d --name starter-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17
npm run migrate
npm run dev
```

With `S3_ENDPOINT` empty, files are kept in `.data/files` on your machine, for development only. In production, set the `S3_*` variables to an S3-compatible bucket (tested on Cloudflare R2) whose CORS allows PUT and GET from your app's origin.

Open http://localhost:3000, sign up, create an organization and upload a file.

`npm run dev` prints the path of every request it serves, and the path of a share link (`/api/filelayer/l/...`) is the link itself: anyone who reads that output can open the file until the link stops working (revoked, expired, used up). Do not paste it into an issue or a chat. `npm start` does not print requests by default.

## Open in a Codespace

The [Codespace](https://codespaces.new/filelayer/nextjs-clerk-starter) installs the starter with `npm ci` and nothing more. It has no database or bucket to run: with `DATABASE_URL` and `S3_ENDPOINT` empty, the records go to a temporary database in `.data/pglite` ([PGlite](https://pglite.dev)) and the files to `.data/files`, both inside the Codespace and for development only. The page and the log say so while it lasts. A production start (`npm start`) without `DATABASE_URL` stops with a message instead.

Then, in its terminal:

```sh
npm run clerk:init   # asks first, then runs npx clerk@4.8.0 init --accountless --framework next
npm run dev
```

`clerk:init` creates a Clerk development application that belongs to no Clerk account, and writes its keys to `.env.local`. It also adds sign-in and sign-up pages under `app/`, may update `package-lock.json`, and keeps its record in `.clerk/`. `.env.local` and `.clerk/` are ignored by git, and `node scripts/ci-smoke.mjs` fails if either is ever tracked. The application stays unclaimed unless you run `npx clerk@4.8.0 auth login`, which claims it into your Clerk account. The Codespace never runs `clerk:init` by itself. The application it creates has Organizations turned off: after you sign up, Clerk asks on the page to turn them on, and one click does it and creates an organization named "My Organization".

Open port 3000 from the Ports tab. Keep it private, as it starts: the app's address in the Codespace is the one share links are built on, and only you can open a private port. Deleting the Codespace deletes `.env.local`, `.clerk/` and both `.data` folders with it.

In a Codespace, the port forwarding hands the app every request with the Origin `http://localhost:3000`, so the app also accepts changes from that origin there, and only there (`allowedOrigins` in `lib/public-url.ts`). A production start with a local origin in `FILELAYER_ALLOWED_ORIGINS` stops with a message.

## Check it

```sh
npx filelayer check --baseUrl http://localhost:3000   # settings, handler, resolveActor and storage, each with what to fix
npx filelayer prove_isolation --baseUrl http://localhost:3000
```

`prove_isolation` signs in as two users of two organizations and tries to reach one's file from the other. It needs the request headers of two real sessions; `node_modules/filelayer/docs/PROVE-ISOLATION.md` explains how to copy them from the browser.

## Deploy

- Run `npm run migrate` before the app starts (on Vercel, `npm run migrate && next build` as the build command). Requests never migrate. Not needed with Managed.
- Set `CRON_SECRET` and call `/api/cron/filelayer-jobs` once a day with `Authorization: Bearer <CRON_SECRET>`, to purge the trash and remove abandoned uploads. On Vercel, the `vercel.json` in this repository does it, once a day in the 04:00 UTC hour (within that hour on the Hobby plan); Vercel sends the `CRON_SECRET` you set as that header. With Filelayer Managed (`FILELAYER_API_KEY` set) none of this is needed: the service runs the cleanup every hour, and the route answers 204 without doing anything, unless `DEMO=1` (below).
- Set `FILELAYER_PUBLIC_URL` to the address people reach the app at. On Vercel it can stay unset: see below.
- For a public demo, set `DEMO=1`: files up to 1 MiB, share links that last one day at most, and deleted files are purged after one day. Any other value leaves those limits off and logs one line saying so.
  With Filelayer Managed, `DEMO=1` also makes the daily cron route move to the trash every file older than 24 hours, in every organization of your Clerk instance, and, once it really moves files, the page says so. It only counts what it would move until you also set `DEMO_SWEEP=on`; it needs `CRON_SECRET` like the self-hosted cleanup, moves at most 200 files a run and stops after 45 seconds, and the rest waits for the next day; its log line counts how many are left. It acts as each member on their own files, and the organization's first admin also takes the files it can see that no current member uploaded; so the private files of someone who has left the organization, or whose Clerk role this app does not map, or of a deleted user or organization, are not reached. Use it with a Filelayer project of its own and a key that exists nowhere else: the route cannot tell which project a key belongs to.

### Deploy on Vercel

The button above deploys the starter with Filelayer Managed. It asks for three values:

- `FILELAYER_API_KEY`: create a project and a key first, with `npx filelayer login`, `npx filelayer projects create` and `npx filelayer keys create <projectId>` as in [Run it](#run-it).
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`: from a Clerk application with Organizations turned on.

`FILELAYER_PUBLIC_URL` can stay unset there: the starter then uses the project's production domain, which Vercel gives it as `VERCEL_PROJECT_PRODUCTION_URL`. Uploads and other changes are accepted only from that address, so a preview deployment refuses them until you add its address to `FILELAYER_ALLOWED_ORIGINS` (comma-separated). If people reach the app at another domain, set `FILELAYER_PUBLIC_URL` to it.

## Where things are

| | |
|---|---|
| `lib/filelayer.ts` | Who is asking, and where files live |
| `lib/demo.ts` | The limits `DEMO=1` turns on |
| `lib/demo-sweep.ts` | The daily demo sweep (`DEMO=1` with Managed) |
| `lib/cron.ts` | Who the cron route lets in, and what it runs |
| `lib/public-url.ts` | The app's public address: share links, and where changes are accepted from |
| `app/api/filelayer/[...path]/route.ts` | Filelayer's handler: every file route |
| `app/files-panel.tsx` | The browser side: upload, list, links, record of access |
| `proxy.ts` | Clerk on every request, except the cleanup route |
| `app/api/cron/filelayer-jobs/route.ts` | The daily cleanup |

## License

Apache-2.0
