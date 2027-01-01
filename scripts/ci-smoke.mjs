// CI smoke: the built app answers, and the file routes refuse a request without a session
// at once instead of hanging. No network beyond this machine; the env holds placeholders only.
import { spawn } from "node:child_process";
import { deepStrictEqual } from "node:assert";
import { demoSettings } from "../lib/demo.ts";
import { publicUrl } from "../lib/public-url.ts";
import { busyLabel, downloads, listState } from "../lib/labels.ts";
await import("./demo-sweep-check.mjs");
await import("./codespaces-check.mjs");

// DEMO: the limits apply with DEMO=1 and only then; any other non-empty value warns once.
const caps = { maxUploadBytes: 1048576, linkLifetimeDefault: "1d", linkLifetimeMax: "1d", trashRetention: "1d" };
for (const [env, want, warns] of [[{}, undefined, 0], [{ DEMO: "" }, undefined, 0], [{ DEMO: "1" }, caps, 0], [{ DEMO: "true" }, undefined, 1], [{ DEMO: "0" }, undefined, 1]]) {
  const lines = [];
  deepStrictEqual(demoSettings(env, (l) => lines.push(l)), want, `demoSettings(${JSON.stringify(env)})`);
  deepStrictEqual(lines.length, warns, `warnings for ${JSON.stringify(env)}`);
}
// Deleted files leave the demo's trash after one day; without DEMO the default stays.
deepStrictEqual(demoSettings({ DEMO: "1" })?.trashRetention, "1d", "DEMO=1 trashRetention");
deepStrictEqual(demoSettings({})?.trashRetention, undefined, "no DEMO, no trashRetention");
console.log("smoke: DEMO settings ok");

// The public address: FILELAYER_PUBLIC_URL first, then Vercel's production domain, else none.
for (const [env, want] of [[{}, undefined], [{ VERCEL_PROJECT_PRODUCTION_URL: "demo.example.com" }, "https://demo.example.com"], [{ FILELAYER_PUBLIC_URL: "https://files.example.com", VERCEL_PROJECT_PRODUCTION_URL: "demo.example.com" }, "https://files.example.com"], [{ FILELAYER_PUBLIC_URL: "", VERCEL_PROJECT_PRODUCTION_URL: "demo.example.com" }, "https://demo.example.com"]]) {
  deepStrictEqual(publicUrl(env), want, `publicUrl(${JSON.stringify(env)})`);
}
console.log("smoke: public URL ok");

// The file panel's words: one download in the singular, a busy button keeps its label and adds an ellipsis.
deepStrictEqual([0, 1, 2].map(downloads), ["0\u00a0downloads", "1\u00a0download", "2\u00a0downloads"], "downloads()");
deepStrictEqual([busyLabel("Move to trash", true), busyLabel("Move to trash", false)], ["Move to trash\u2026", "Move to trash"], "busyLabel()");
// The list: Loading only before the first answer with no error; a failed first list shows the error and Try again.
deepStrictEqual([listState(null, null), listState(null, "offline"), listState([], null), listState([{}], null), listState([], "later error")], ["loading", "failed", "empty", "files", "empty"], "listState()");
console.log("smoke: panel labels ok");

const port = 3100;
const base = `http://127.0.0.1:${port}`;
const server = spawn("npx", ["next", "start", "-p", String(port)], { stdio: ["ignore", "inherit", "inherit"] });
const stop = (code) => { server.kill(); process.exit(code); };

const get = (path, ms) => fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(ms) });

let up = false;
for (let i = 0; i < 60 && !up; i++) {
  try { await get("/", 2000); up = true; } catch { await new Promise((r) => setTimeout(r, 500)); }
}
if (!up) { console.error("smoke: the server did not answer within 30 s"); stop(1); }

const checks = [
  ["/", [200]],
  ["/api/filelayer/files", [401]],
  ["/api/filelayer/no-such-route", [404]],
];
let failed = 0;
for (const [path, expected] of checks) {
  const t0 = Date.now();
  try {
    const r = await get(path, 5000);
    await r.body?.cancel();
    const ok = expected.includes(r.status);
    console.log(`smoke: ${path} ${r.status} in ${Date.now() - t0} ms ${ok ? "ok" : `FAIL (expected ${expected.join(" or ")})`}`);
    if (!ok) failed++;
  } catch (e) {
    console.log(`smoke: ${path} FAIL, ${e.name} after ${Date.now() - t0} ms`);
    failed++;
  }
}
// The signed-out home page: a skip link to the main region, and the browser bars in the light and dark backgrounds.
try {
  const r = await get("/", 5000);
  const html = await r.text();
  const wants = [
    ['skip link', /<a href="#main"[^>]*>Skip to content<\/a>/],
    ['main target', /<main id="main"/],
    // Attribute order is Next's to choose, so each pair is matched inside one tag, in either order.
    ['light theme-color', /<meta name="theme-color"(?=[^>]*content="#ffffff")(?=[^>]*media="\(prefers-color-scheme: light\)")[^>]*>/],
    ['dark theme-color', /<meta name="theme-color"(?=[^>]*content="#0a0a0a")(?=[^>]*media="\(prefers-color-scheme: dark\)")[^>]*>/],
  ];
  for (const [what, re] of wants) {
    const ok = re.test(html);
    console.log(`smoke: home page ${what} ${ok ? "ok" : "FAIL"}`);
    if (!ok) failed++;
  }
} catch (e) {
  console.log(`smoke: home page FAIL, ${e.name}`);
  failed++;
}
server.kill();

// A production start without DATABASE_URL (and without FILELAYER_API_KEY) must stop with a message
// that says what to set, not reach for a Postgres on localhost or fall back to the temporary database.
const port2 = port + 1;
const env2 = { ...process.env };
delete env2.DATABASE_URL;
delete env2.FILELAYER_API_KEY;
let out2 = "";
const server2 = spawn("npx", ["next", "start", "-p", String(port2)], { env: env2, stdio: ["ignore", "pipe", "pipe"] });
server2.stdout.on("data", (d) => (out2 += d));
server2.stderr.on("data", (d) => (out2 += d));
let status2 = null;
for (let i = 0; i < 60 && status2 === null; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${port2}/api/filelayer/files`, { redirect: "manual", signal: AbortSignal.timeout(5000) });
    await r.body?.cancel();
    status2 = r.status;
  } catch { await new Promise((r) => setTimeout(r, 500)); }
}
await new Promise((r) => setTimeout(r, 300));
server2.kill();
const said = out2.includes("Set DATABASE_URL (or FILELAYER_API_KEY)");
const ok2 = status2 === 500 && said;
console.log(`smoke: production start without DATABASE_URL: ${status2}, message ${said ? "printed" : "missing"} ${ok2 ? "ok" : "FAIL"}`);
if (!ok2) failed++;
process.exit(failed ? 1 : 0);
