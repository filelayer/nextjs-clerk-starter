// Which database the self-hosted mode uses (not read with FILELAYER_API_KEY, where Managed keeps the records):
// - DATABASE_URL set: that Postgres.
// - otherwise, in development only: a temporary PGlite database in .data/pglite, so the app runs
//   in a Codespace or on a laptop with no Postgres. It lives in that folder, one process uses it,
//   and deleting the folder starts over. A production start without DATABASE_URL stops here, with
//   this message, instead of trying a Postgres on localhost.
export const TEMPORARY_DATABASE_DIR = ".data/pglite";

export function databaseChoice(env: Record<string, string | undefined> = process.env): "postgres" | "temporary" {
  if (env.DATABASE_URL) return "postgres";
  if (env.NODE_ENV === "production") {
    throw new Error(`Set DATABASE_URL (or FILELAYER_API_KEY): the temporary database in ${TEMPORARY_DATABASE_DIR} is for development only.`);
  }
  return "temporary";
}

export const TEMPORARY_DATABASE_LINE = `No DATABASE_URL: using a temporary database in ${TEMPORARY_DATABASE_DIR}, for development only. Delete the folder to start over.`;

// True when the page should say the database is temporary.
export function usesTemporaryDatabase(env: Record<string, string | undefined> = process.env) {
  return !env.FILELAYER_API_KEY && !env.DATABASE_URL && env.NODE_ENV !== "production";
}
