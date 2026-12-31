import { filelayer, s3, disk } from "filelayer";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import { mkdirSync } from "node:fs";
import { auth } from "@clerk/nextjs/server";
import { demoSettings } from "./demo";
import { publicUrl as appPublicUrl, allowedOrigins as appAllowedOrigins } from "./public-url";
import { databaseChoice, TEMPORARY_DATABASE_DIR, TEMPORARY_DATABASE_LINE } from "./database";

// Clerk's default organization roles, mapped to Filelayer's. A Clerk role that is not
// here gets no access (role null). Map a custom role to give one, as "org:viewer": "viewer".
export const ROLES: Record<string, "viewer" | "member" | "admin" | "owner"> = { "org:admin": "admin", "org:member": "member" };

// Who is asking: the signed-in Clerk user, in the active Clerk organization.
// Never from the URL, the body or a header.
async function resolveActor() {
  const { userId, orgId, orgRole } = await auth();
  if (!userId || !orgId) return null;
  return { user: userId, workspace: orgId, role: orgRole && Object.hasOwn(ROLES, orgRole) ? ROLES[orgRole] : null };
}

// Two ways to run it, chosen by the environment:
// - FILELAYER_API_KEY set: Filelayer Managed keeps the records and the files.
// - otherwise: your Postgres (DATABASE_URL) and your S3-compatible bucket (S3_*),
//   or, in development only, a temporary database (lib/database.ts) and a folder on this machine.
function storage() {
  if (process.env.S3_ENDPOINT) {
    return s3({
      endpoint: process.env.S3_ENDPOINT,
      bucket: process.env.S3_BUCKET!,
      region: process.env.S3_REGION ?? "auto",
      accessKeyId: process.env.S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    });
  }
  if (process.env.NODE_ENV === "production") throw new Error("Set S3_ENDPOINT (or FILELAYER_API_KEY): the local folder is for development only.");
  return disk(".data/files");
}

// The temporary database is opened on its first query, not when this module is loaded: Next loads
// the module in more than one process while it compiles, and only the process that serves the
// requests may open the folder. One instance per process, kept across reloads in development.
const cache = globalThis as unknown as { __starterPglite?: PGlite };
function openTemporaryDatabase() {
  if (!cache.__starterPglite) {
    console.warn(TEMPORARY_DATABASE_LINE);
    mkdirSync(TEMPORARY_DATABASE_DIR, { recursive: true }); // PGlite does not create the parent folder
    cache.__starterPglite = new PGlite(TEMPORARY_DATABASE_DIR);
  }
  return cache.__starterPglite;
}
const temporaryDatabase = () => ({
  query: <R,>(sql: string, params?: unknown[]) => openTemporaryDatabase().query<R>(sql, params),
  transaction: <T,>(fn: (tx: { query: PGlite["query"] }) => Promise<T>) => openTemporaryDatabase().transaction(fn),
});

const settings = demoSettings();

const publicUrl = appPublicUrl();
const allowedOrigins = appAllowedOrigins();

export const fl = process.env.FILELAYER_API_KEY
  ? filelayer({ resolveActor, settings, publicUrl, allowedOrigins })
  : databaseChoice() === "temporary"
    ? filelayer({
        settings,
        database: temporaryDatabase(),
        storage: storage(),
        publicUrl,
        allowedOrigins,
        // One process on a database of its own: the tables are created on first use.
        migrations: "auto",
        resolveActor,
      })
    : filelayer({
        settings,
        database: new Pool({ connectionString: process.env.DATABASE_URL }),
        storage: storage(),
        publicUrl,
        allowedOrigins,
        // Migrated in the deploy step (npm run migrate), never on a request.
        migrations: "deploy",
        resolveActor,
      });
