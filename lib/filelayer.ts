import { filelayer, s3, disk } from "filelayer";
import { Pool } from "pg";
import { auth } from "@clerk/nextjs/server";
import { demoSettings } from "./demo";
import { publicUrl as appPublicUrl } from "./public-url";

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
//   or, with no S3_ENDPOINT, a folder on this machine for local development only.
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

const settings = demoSettings();

const publicUrl = appPublicUrl();

export const fl = process.env.FILELAYER_API_KEY
  ? filelayer({ resolveActor, settings, publicUrl })
  : filelayer({
      settings,
      database: new Pool({ connectionString: process.env.DATABASE_URL }),
      storage: storage(),
      publicUrl,
      // Migrated in the deploy step (npm run migrate), never on a request.
      migrations: "deploy",
      resolveActor,
    });
