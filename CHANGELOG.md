# Changelog

This is the Next.js + Clerk + Filelayer starter: a Next.js app where each Clerk organization has its own private files, with share links you can take back and a record of who opened what. Files are handled by Filelayer, an open-source TypeScript library for your users' files.

## The page, checked against Vercel's Web Interface Guidelines (unreleased)

Vercel's template directory asks for a design that follows its Web Interface Guidelines (vercel.com/design/guidelines). On 1 January 2027 the page was read against them and these changed:

Moving a file to the trash now asks first, in place, as revoking a link already did, because the trash revokes the file's share links for good and stops serving a public file. While the list loads the page says "Loading…", and "No files yet." appears only once the list has loaded and holds no file that person can see. If that first list fails, the page shows the error and a "Try again" button instead of a "Loading…" that never ends. A button that is working keeps its label and adds an ellipsis, as in "Move to trash…". On phones the file picker and the visibility menu use 16 px text, so iOS does not zoom in on them, and buttons are at least 44 px tall; from the sm breakpoint up both keep their size. Long file names wrap instead of overflowing the row. A link opened once reads "1 download".

The page has a "Skip to content" link that appears on the first Tab, the browser's bars take the page's light or dark background (theme-color), the text uses the system font instead of Arial, and the unused Geist font variables are gone. The record of access has padding in its cells.

The smoke check covers the download count, the busy label, the state of the list, the skip link and both theme colors. The rest was checked by reading the code and by the type check and the build: nobody has looked at it on a screen, because that needs Clerk keys.

## The Codespace section says Organizations start turned off (unreleased)

The application `clerk:init` creates has Organizations turned off. In a codespace on 31 December 2026, Clerk asked to turn them on after sign-up, and one click did it and created "My Organization". The section "Open in a Codespace" now says so.

## The Codespace configuration, fixed (unreleased)

The image was named by a tag and a digest together, the form the check in `scripts/codespaces-check.mjs` asked for. On 31 December 2026 a codespace of the Supabase starter, with the same image string and also a Docker feature named the same way, opened in recovery mode. The feature was what failed; for the image, its creation log said the name "could not be parsed", and whether that alone stops a codespace was not seen. The image is now named by its digest alone, which still pins it, with its version in a comment, and the check asks for the digest alone.

The same codespace showed that the port forwarding hands the app every request with the Origin `http://localhost:3000`, while Filelayer accepts changes only from the app's own address, so it refused the upload as a change from another site. In a Codespace, and only there, the starter now adds that one origin to `allowedOrigins` (`lib/public-url.ts`), keeping anything set in `FILELAYER_ALLOWED_ORIGINS`. Outside a Codespace nothing changes. A production start with a local origin in `FILELAYER_ALLOWED_ORIGINS` now stops with a message. The smoke check covers each case, and that a page on another site is still refused.

## Open in a Codespace (unreleased)

Until now, trying the starter meant a Clerk application, a Postgres and a clone. Now it has a GitHub Codespace configuration that installs it with `npm ci` and nothing else, and it no longer needs a Postgres in development.

The Codespace image is pinned (by version and digest at first; see above) and installs from the lockfile. Without `DATABASE_URL`, development uses a temporary PGlite database in `.data/pglite`, opened on the first query. That detail matters: measured on 31 December 2026 with Next 16.5.3, `next dev` loaded the server code in three processes, and when the database opened as the module loaded, all three opened the same folder, which can corrupt it. Opened on the first query, only the process that serves requests touches it. A production start without `DATABASE_URL` stops with a message rather than reaching for a Postgres on localhost.

Clerk is set up by hand with `npm run clerk:init`, which asks first and runs `clerk@4.8.0 init --accountless`: a development application with no Clerk account, its keys in `.env.local`. The Codespace never runs it on its own, because it creates something at Clerk. `.env.local` and `.clerk/` are ignored, and the smoke check fails if either is tracked.

In a Codespace the app's public address, which share links and uploads use, is now the forwarded address of port 3000, read from the variables Codespaces sets.
