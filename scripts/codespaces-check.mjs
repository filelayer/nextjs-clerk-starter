// Checks of what makes the starter open in a GitHub Codespace safely: the temporary database is for
// development only, nothing of Clerk's or any .env file is tracked, the Codespace does not run
// Clerk's setup by itself, and every version it uses is fixed. Imported by scripts/ci-smoke.mjs.
import { deepStrictEqual, strictEqual, throws, ok } from "node:assert";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { databaseChoice, usesTemporaryDatabase } from "../lib/database.ts";
import { publicUrl, allowedOrigins, CODESPACE_ORIGIN } from "../lib/public-url.ts";
import { filelayer, memory } from "filelayer";
import { PGlite } from "@electric-sql/pglite";

// --- the database ---
deepStrictEqual(databaseChoice({ DATABASE_URL: "postgres://x" }), "postgres", "DATABASE_URL set");
deepStrictEqual(databaseChoice({ DATABASE_URL: "postgres://x", NODE_ENV: "production" }), "postgres", "production with DATABASE_URL");
deepStrictEqual(databaseChoice({ NODE_ENV: "development" }), "temporary", "development without DATABASE_URL");
deepStrictEqual(databaseChoice({}), "temporary", "no NODE_ENV, no DATABASE_URL");
throws(() => databaseChoice({ NODE_ENV: "production" }), /^Error: Set DATABASE_URL \(or FILELAYER_API_KEY\)/, "production without DATABASE_URL must stop");
throws(() => databaseChoice({ NODE_ENV: "production", DATABASE_URL: "" }), /Set DATABASE_URL/, "an empty DATABASE_URL is not one");
for (const [env, want] of [
  [{}, true],
  [{ NODE_ENV: "development" }, true],
  [{ DATABASE_URL: "postgres://x" }, false],
  [{ FILELAYER_API_KEY: "placeholder" }, false],
  [{ NODE_ENV: "production" }, false],
]) strictEqual(usesTemporaryDatabase(env), want, `usesTemporaryDatabase(${JSON.stringify(env)})`);
console.log("smoke: temporary database ok");

// --- the address in a Codespace ---
const cs = { CODESPACE_NAME: "fuzzy-space-x1", GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: "app.github.dev" };
strictEqual(publicUrl(cs), "https://fuzzy-space-x1-3000.app.github.dev", "Codespace, port 3000");
strictEqual(publicUrl({ ...cs, PORT: "4000" }), "https://fuzzy-space-x1-4000.app.github.dev", "Codespace, PORT");
strictEqual(publicUrl({ ...cs, FILELAYER_PUBLIC_URL: "https://files.example.com" }), "https://files.example.com", "FILELAYER_PUBLIC_URL first");
strictEqual(publicUrl({ CODESPACE_NAME: "fuzzy-space-x1" }), undefined, "half a Codespace is none");
console.log("smoke: Codespace address ok");

// --- the extra origin in a Codespace: there, only there, never in production ---
deepStrictEqual(CODESPACE_ORIGIN, "http://localhost:3000");
deepStrictEqual(allowedOrigins(cs), ["http://localhost:3000"], "in a Codespace the forwarded Origin is added");
deepStrictEqual(allowedOrigins({ ...cs, FILELAYER_ALLOWED_ORIGINS: "https://a.example.com" }), ["https://a.example.com", "http://localhost:3000"], "and FILELAYER_ALLOWED_ORIGINS is kept");
strictEqual(allowedOrigins({}), undefined, "outside a Codespace nothing is passed, so Filelayer reads FILELAYER_ALLOWED_ORIGINS itself");
strictEqual(allowedOrigins({ CODESPACE_NAME: "fuzzy-space-x1" }), undefined, "half a Codespace is none");
strictEqual(allowedOrigins({ ...cs, NODE_ENV: "production" }), undefined, "never in production, even in a Codespace");
throws(() => allowedOrigins({ NODE_ENV: "production", FILELAYER_ALLOWED_ORIGINS: "https://a.example.com, http://localhost:3000" }), /local origin is for development only/, "production with a localhost origin must stop");
throws(() => allowedOrigins({ NODE_ENV: "production", FILELAYER_ALLOWED_ORIGINS: "http://127.0.0.1:3000" }), /local origin/, "127.0.0.1 too");
strictEqual(allowedOrigins({ NODE_ENV: "production", FILELAYER_ALLOWED_ORIGINS: "https://a.example.com" }), undefined, "production with a real origin is fine");

// The added origin joins publicUrl's, it does not replace it, and another site is still refused:
// the real handler, on a database and a store in memory, without a signed-in user.
{
  const db = new PGlite();
  const app = filelayer({ database: db, storage: memory(), publicUrl: publicUrl(cs), allowedOrigins: allowedOrigins(cs), migrations: "auto", resolveActor: async () => null });
  const post = (origin) => app.handlers.next.POST(new Request("https://fuzzy-space-x1-3000.app.github.dev/api/filelayer/uploads", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ name: "a.txt", size: 1 }),
  }), { params: Promise.resolve({ path: ["uploads"] }) });
  const other = await post("https://evil.example.com");
  strictEqual(other.status, 403, "another site's page is refused");
  strictEqual(JSON.stringify(await other.json()).includes("cross_site_request"), true, "as cross_site_request");
  for (const origin of ["https://fuzzy-space-x1-3000.app.github.dev", "http://localhost:3000"]) {
    const r = await post(origin);
    ok(r.status !== 403, `${origin} passes the origin check (got ${r.status})`);
    await r.body?.cancel();
  }
  await db.close();
}
// lib/filelayer.ts hands the list to filelayer() in its three modes (Managed, temporary, Postgres).
{
  const src = readFileSync("lib/filelayer.ts", "utf8");
  ok(/const allowedOrigins = appAllowedOrigins\(\);/.test(src), "lib/filelayer.ts computes allowedOrigins once, at start");
  strictEqual((src.match(/^\s*allowedOrigins,$/gm) ?? []).length + (src.match(/publicUrl, allowedOrigins \}/g) ?? []).length, 3, "allowedOrigins passed in all three modes");
}
console.log("smoke: Codespace origin ok");

// --- nothing secret is tracked ---
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
const secret = tracked.filter((p) => /(^|\/)\.clerk\//.test(p) || (/(^|\/)\.env/.test(p) && !/(^|\/)\.env\.example$/.test(p)));
deepStrictEqual(secret, [], "tracked files that must never be: .clerk/ or .env* other than .env.example");
const ignore = readFileSync(".gitignore", "utf8").split("\n").map((l) => l.trim());
ok(ignore.includes("/.clerk/"), ".gitignore must ignore /.clerk/");
ok(ignore.includes(".env*"), ".gitignore must ignore .env*");
console.log("smoke: no .clerk/ or .env tracked ok");

// --- the Codespace: fixed versions, and Clerk only by hand ---
const dc = JSON.parse(readFileSync(".devcontainer/devcontainer.json", "utf8").replace(/^\s*\/\/.*$/gm, ""));
// Digest alone. "name:tag@sha256:..." was what this check asked for until 31 December 2026, and
// the Supabase starter's codespace was then created in recovery mode ("Could not parse image name").
ok(/^[a-z0-9.\/-]+@sha256:[0-9a-f]{64}$/.test(dc.image), `devcontainer image pinned by digest alone, no tag: ${dc.image}`);
for (const hook of ["onCreateCommand", "updateContentCommand", "postCreateCommand", "postStartCommand", "postAttachCommand", "initializeCommand"]) {
  const cmd = JSON.stringify(dc[hook] ?? "");
  ok(!/clerk/i.test(cmd), `${hook} must not run Clerk's setup: ${cmd}`);
  ok(!/\b(curl|wget)\b/.test(cmd), `${hook} must not download and run anything: ${cmd}`);
}
strictEqual(dc.postCreateCommand, "npm ci", "the Codespace installs from the lockfile only");
const init = readFileSync("scripts/clerk-init.mjs", "utf8");
ok(/const CLERK_CLI = "clerk@\d+\.\d+\.\d+";/.test(init), "clerk CLI pinned to one version");
ok(/answer !== "y" && answer !== "yes"/.test(init), "clerk-init asks before it runs");
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
ok(/^\d+\.\d+\.\d+$/.test(pkg.dependencies["@electric-sql/pglite"]), "PGlite pinned exactly");
console.log("smoke: Codespace setup ok");

// The temporary database opens on its first query, never when lib/filelayer.ts loads: next dev loads
// that module in three processes, and two PGlite instances on one folder can corrupt it. Measured on
// 31 Dec 2026: opened at load, three processes logged the line; opened on first query, one did.
const flSource = readFileSync("lib/filelayer.ts", "utf8");
const opens = flSource.match(/new PGlite\(/g) ?? [];
strictEqual(opens.length, 1, "one place constructs PGlite");
const body = flSource.slice(flSource.indexOf("function openTemporaryDatabase()"), flSource.indexOf("const temporaryDatabase = () =>"));
ok(body.includes("new PGlite("), "PGlite is constructed only inside openTemporaryDatabase()");
ok(/query: [^\n]*openTemporaryDatabase\(\)\.query/.test(flSource) && /transaction: [^\n]*openTemporaryDatabase\(\)\.transaction/.test(flSource), "query and transaction open it on first use");
ok(body.includes("mkdirSync(TEMPORARY_DATABASE_DIR, { recursive: true })"), "the folder is created first: PGlite does not create it");
console.log("smoke: temporary database opens on first query ok");
