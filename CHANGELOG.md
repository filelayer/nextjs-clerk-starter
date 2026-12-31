# Changelog

This is the Next.js + Clerk + Filelayer starter: a Next.js app where each Clerk organization has its own private files, with share links you can take back and a record of who opened what. Files are handled by Filelayer, an open-source TypeScript library for your users' files.

## Open in a Codespace (unreleased)

Until now, trying the starter meant a Clerk application, a Postgres and a clone. Now it has a GitHub Codespace configuration that installs it with `npm ci` and nothing else, and it no longer needs a Postgres in development.

The Codespace image is pinned by version and digest and installs from the lockfile. Without `DATABASE_URL`, development uses a temporary PGlite database in `.data/pglite`, opened on the first query. That detail matters: measured on 31 December 2026 with Next 16.5.3, `next dev` loaded the server code in three processes, and when the database opened as the module loaded, all three opened the same folder, which can corrupt it. Opened on the first query, only the process that serves requests touches it. A production start without `DATABASE_URL` stops with a message rather than reaching for a Postgres on localhost.

Clerk is set up by hand with `npm run clerk:init`, which asks first and runs `clerk@4.8.0 init --accountless`: a development application with no Clerk account, its keys in `.env.local`. The Codespace never runs it on its own, because it creates something at Clerk. `.env.local` and `.clerk/` are ignored, and the smoke check fails if either is tracked.

In a Codespace the app's public address, which share links and uploads use, is now the forwarded address of port 3000, read from the variables Codespaces sets.
