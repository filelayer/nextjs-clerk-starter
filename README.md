# Next.js + Clerk + Filelayer starter

A Next.js app where each Clerk organization has its own private files. Members upload and download, share a file with someone outside through a link, take that link back at any time, and admins read who opened what.

Files are handled by [Filelayer](https://filelayer.dev), an open-source TypeScript library for your users' files. It is an alpha (`filelayer@1.0.0-alpha.5`): read its [LIMITATIONS.md](https://github.com/filelayer/filelayer/blob/a1-core/packages/a1/LIMITATIONS.md) before you depend on it.

## What it does

- Upload from the browser with progress. With Managed or your own bucket the bytes go straight to storage; with the local development folder they go through the app. A file is visible to the whole organization, or only to the person who uploaded it.
- Download through a short-lived URL.
- Share links that expire in 7 days and can be revoked one by one. A revoked link stops working on the next request.
- Trash instead of delete.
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

> **Known issue with Managed in alpha.5.** Opening a share link does not answer: inside a Next.js app, `filelayer@1.0.0-alpha.5` waits on a response body cancel that Next's fetch never completes. Uploads, downloads from the file list and revoking a link are not affected. The fix is in alpha.6, which is not on npm yet.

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

## Check it

```sh
npx filelayer check --baseUrl http://localhost:3000   # settings, handler, resolveActor and storage, each with what to fix
npx filelayer prove_isolation --baseUrl http://localhost:3000
```

`prove_isolation` signs in as two users of two organizations and tries to reach one's file from the other. It needs the request headers of two real sessions; `node_modules/filelayer/docs/PROVE-ISOLATION.md` explains how to copy them from the browser.

## Deploy

- Run `npm run migrate` before the app starts (on Vercel, `npm run migrate && next build` as the build command). Requests never migrate. Not needed with Managed.
- Set `CRON_SECRET` and call `/api/cron/filelayer-jobs` once a day with `Authorization: Bearer <CRON_SECRET>`, to purge the trash and remove abandoned uploads. On Vercel, the `vercel.json` in this repository does it, once a day in the 04:00 UTC hour (within that hour on the Hobby plan); Vercel sends the `CRON_SECRET` you set as that header. With Filelayer Managed (`FILELAYER_API_KEY` set) none of this is needed: the service runs the cleanup every hour, and the route answers 204 without doing anything.
- Set `FILELAYER_PUBLIC_URL` to the address people reach the app at.

## Where things are

| | |
|---|---|
| `lib/filelayer.ts` | Who is asking, and where files live |
| `app/api/filelayer/[...path]/route.ts` | Filelayer's handler: every file route |
| `app/files-panel.tsx` | The browser side: upload, list, links, record of access |
| `proxy.ts` | Clerk on every request, except the cleanup route |
| `app/api/cron/filelayer-jobs/route.ts` | The daily cleanup |

## License

Apache-2.0
