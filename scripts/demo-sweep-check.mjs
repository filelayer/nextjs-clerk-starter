// Checks of the demo sweep and of the cron route's answers, with doubles only: no network, no Clerk, no
// Filelayer. Imported by scripts/ci-smoke.mjs, so CI runs it on Node 22 and 26.
import { deepStrictEqual, strictEqual, ok } from "node:assert";
import { cronResponse, sweepMode } from "../lib/cron.ts";
import { readFileSync } from "node:fs";
import { sweep, SWEEP_BUDGET_MS, SWEEP_LIMIT, SWEEP_MAX_AGE_MS } from "../lib/demo-sweep.ts";

// --- the route: who gets in, and what runs ---
const calls = [];
const work = { sweep: async (mode) => (calls.push(`sweep:${mode}`), { mode }), jobs: async () => (calls.push("jobs"), {}) };
const req = (auth) => new Request("http://x/api/cron/filelayer-jobs", auth === undefined ? {} : { headers: { authorization: auth } });
const managedDemo = { FILELAYER_API_KEY: "placeholder", DEMO: "1", CRON_SECRET: "s3cret" };
for (const [what, env, auth, status, ran] of [
  ["managed, no DEMO: 204, nothing runs", { FILELAYER_API_KEY: "placeholder", CRON_SECRET: "s3cret" }, undefined, 204, []],
  ["managed+DEMO, no header", managedDemo, undefined, 401, []],
  ["managed+DEMO, wrong secret", managedDemo, "Bearer nope", 401, []],
  ["managed+DEMO, secret plus one character", managedDemo, "Bearer s3cretx", 401, []],
  ["managed+DEMO, secret without Bearer", managedDemo, "s3cret", 401, []],
  ["managed+DEMO, no CRON_SECRET set", { ...managedDemo, CRON_SECRET: undefined }, "Bearer ", 401, []],
  ["managed+DEMO, empty CRON_SECRET", { ...managedDemo, CRON_SECRET: "" }, "Bearer ", 401, []],
  ["managed+DEMO, right secret: dry by default", managedDemo, "Bearer s3cret", 200, ["sweep:dry"]],
  ["DEMO_SWEEP=true is not on", { ...managedDemo, DEMO_SWEEP: "true" }, "Bearer s3cret", 200, ["sweep:dry"]],
  ["DEMO_SWEEP=ON is not on", { ...managedDemo, DEMO_SWEEP: "ON" }, "Bearer s3cret", 200, ["sweep:dry"]],
  ["DEMO_SWEEP=on moves", { ...managedDemo, DEMO_SWEEP: "on" }, "Bearer s3cret", 200, ["sweep:on"]],
  ["managed, DEMO=true is not DEMO=1", { ...managedDemo, DEMO: "true" }, "Bearer s3cret", 204, []],
  ["self-hosted, right secret: jobs", { CRON_SECRET: "s3cret", DEMO: "1" }, "Bearer s3cret", 200, ["jobs"]],
  ["self-hosted, wrong secret", { CRON_SECRET: "s3cret" }, "Bearer x", 401, []],
]) {
  calls.length = 0;
  const log = console.log;
  console.log = () => {};
  const r = await cronResponse(req(auth), env, work);
  console.log = log;
  strictEqual(r.status, status, what);
  deepStrictEqual(calls, ran, what);
}
// The page's notice follows sweepMode: only "on" shows it, so a dry demo does not claim to delete anything.
for (const [env, want] of [[{}, "off"], [{ DEMO: "1" }, "off"], [{ FILELAYER_API_KEY: "k" }, "off"], [{ FILELAYER_API_KEY: "k", DEMO: "1" }, "dry"], [{ FILELAYER_API_KEY: "k", DEMO: "1", DEMO_SWEEP: "yes" }, "dry"], [{ FILELAYER_API_KEY: "k", DEMO: "1", DEMO_SWEEP: "on" }, "on"], [{ FILELAYER_API_KEY: "k", DEMO: "true", DEMO_SWEEP: "on" }, "off"]]) {
  strictEqual(sweepMode(env), want, `sweepMode(${JSON.stringify(env)})`);
}
console.log("smoke: cron route answers ok");

// --- the sweep, against an in-memory store with Filelayer's visibility rules ---
const DAY = SWEEP_MAX_AGE_MS;
const T = Date.parse("2027-01-10T12:00:00Z");
const old = new Date(T - DAY - 60_000).toISOString();
const young = new Date(T - DAY + 60_000).toISOString();
function store(files) {
  const live = new Map(files.map((f) => [f.id, { ...f }]));
  const trashed = new Set();
  // What files.list shows an actor: ready files of its workspace that are not someone else's private ones
  // (adminPrivateAccess "none"), in id order, a page of `size`.
  const visible = (a) => [...live.values()].filter((f) => f.workspace === a.workspace && !trashed.has(f.id) && (f.access !== "private" || f.uploadedBy === a.user)).sort((x, y) => (x.id < y.id ? -1 : 1));
  return {
    trashed,
    list: async (a, cursor, size = 2) => {
      await null;
      const all = visible(a).filter((f) => !cursor || f.id > cursor);
      const files = all.slice(0, size);
      return { files, nextCursor: all.length > size ? files.at(-1).id : null };
    },
    trash: async (a, id) => {
      await null;
      const f = live.get(id);
      if (!f || trashed.has(id) || f.workspace !== a.workspace || (f.access === "private" && f.uploadedBy !== a.user)) throw Object.assign(new Error("not found"), { code: "not_found" });
      // Only the uploader, or an admin or owner for files they can see, may move a file (spec, files.delete).
      if (f.uploadedBy !== a.user && a.role !== "admin" && a.role !== "owner") throw Object.assign(new Error("forbidden"), { code: "forbidden" });
      trashed.add(id);
    },
  };
}
const orgs = { o1: [{ user: "u1", role: "member" }, { user: "u2", role: "admin" }, { user: "u3", role: null }], o2: [{ user: "u4", role: "member" }] };
const deps = (s, extra = {}) => ({
  organizations: async function* () { for (const o of Object.keys(orgs)) yield o; },
  members: async function* (o) { for (const m of orgs[o]) yield m; },
  list: (a, c) => s.list(a, c),
  trash: (a, id) => s.trash(a, id),
  now: () => T,
  ...extra,
});
const files = () => [
  { id: "f01", workspace: "o1", uploadedBy: "u1", access: "workspace", createdAt: old },
  { id: "f02", workspace: "o1", uploadedBy: "u1", access: "private", createdAt: old },
  { id: "f03", workspace: "o1", uploadedBy: "u1", access: "workspace", createdAt: young },
  { id: "f04", workspace: "o1", uploadedBy: "u2", access: "private", createdAt: old },
  { id: "f05", workspace: "o1", uploadedBy: null, access: "workspace", createdAt: old },
  { id: "f06", workspace: "o1", uploadedBy: "gone", access: "private", createdAt: old }, // left the org: the LIMIT
  { id: "f07", workspace: "o1", uploadedBy: "u3", access: "workspace", createdAt: old }, // no role: the admin takes it
  { id: "f10", workspace: "o1", uploadedBy: "gone", access: "workspace", createdAt: old }, // left: the admin takes it
  { id: "f11", workspace: "o1", uploadedBy: "u3", access: "private", createdAt: old }, // no role, private: the LIMIT
  { id: "f08", workspace: "o2", uploadedBy: "u4", access: "workspace", createdAt: old },
  { id: "f09", workspace: "o2", uploadedBy: "u4", access: "private", createdAt: young },
];

// Dry: counts and moves nothing.
{
  const s = store(files());
  const r = await sweep(deps(s), { mode: "dry" });
  deepStrictEqual({ ...r }, { mode: "dry", workspaces: 2, reviewed: r.reviewed, matched: 7, moved: 0, alreadyGone: 0, failed: 0, pending: 0, pendingComplete: true, more: false, perWorkspace: [6, 1] });
  strictEqual(s.trashed.size, 0, "dry moves nothing");
}
// On: own files older than a day, and the first admin takes what members with a role did not upload.
{
  const s = store(files());
  const r = await sweep(deps(s), { mode: "on" });
  deepStrictEqual([...s.trashed].sort(), ["f01", "f02", "f04", "f05", "f07", "f08", "f10"], "on: the old own files and the no-uploader one");
  strictEqual(r.moved, 7);
  ok(!s.trashed.has("f06") && !s.trashed.has("f11"), "the LIMIT: private files of someone nobody acts as stay");
  // An answer holds counts only.
  ok(!/f\d\d|u\d|o\d|gone/.test(JSON.stringify(r)), "no ids in the result");
}
// The cap: at most `limit` a pass, then more.
{
  const s = store(files());
  const r = await sweep(deps(s), { mode: "on", limit: 2 });
  strictEqual(r.moved, 2);
  strictEqual(r.more, true, "limit reached: more");
  // What is left is counted for the log: the 5 other old files, fully counted within the budget.
  strictEqual(r.pending, 5, "limit reached: pending counts what is left");
  strictEqual(r.pendingComplete, true);
  strictEqual(s.trashed.size, 2, "counting past the cap moves nothing");
  const r2 = await sweep(deps(s), { mode: "on" });
  strictEqual(r.moved + r2.moved, 7, "the next pass takes the rest");
  strictEqual(r2.more, false);
  strictEqual(r2.pending, 0);
}
// The time budget, with a clock that moves 1 s at every read: stops, says more, and the rest stays.
{
  const s = store(files());
  let t = T;
  const r = await sweep(deps(s, { now: () => (t += 1000) }), { mode: "on", budgetMs: 4000 });
  strictEqual(r.more, true, "budget spent: more");
  strictEqual(r.pendingComplete, false, "budget spent: the count of what is left is only a floor");
  ok(r.moved < 7, "budget spent: not everything moved");
  strictEqual(r.failed, 0);
}
// Two passes at once over the same files: every old own file moved once; the loser counts it as already
// gone; nothing outside the filter is touched.
{
  const s = store(files());
  const [a, b] = await Promise.all([sweep(deps(s), { mode: "on" }), sweep(deps(s), { mode: "on" })]);
  deepStrictEqual([...s.trashed].sort(), ["f01", "f02", "f04", "f05", "f07", "f08", "f10"], "two at once: same set");
  strictEqual(a.moved + b.moved, 7, "each file moved once");
  strictEqual(a.failed + b.failed, 0, "no failures");
  // The race was reached: one pass found files the other had just moved.
  ok(a.alreadyGone + b.alreadyGone > 0, `two at once: the race was not reached (${JSON.stringify([a, b])})`);
}
// A failure that is not not_found is counted and the pass goes on.
{
  const s = store(files());
  const r = await sweep(deps(s, { trash: async (a, id) => { if (id === "f01") throw Object.assign(new Error("x"), { code: "unavailable" }); return s.trash(a, id); } }), { mode: "on" });
  strictEqual(r.failed, 1);
  strictEqual(r.moved, 6);
}
// The defaults, with no options: the cap is SWEEP_LIMIT and the budget SWEEP_BUDGET_MS, so the figures
// checked against the README below are the ones a pass really uses.
{
  const many = Array.from({ length: SWEEP_LIMIT + 1 }, (_, i) => ({ id: `m${String(i).padStart(4, "0")}`, workspace: "o2", uploadedBy: "u4", access: "workspace", createdAt: old }));
  const s = store(many);
  const r = await sweep(deps(s), { mode: "on" });
  strictEqual(r.moved, SWEEP_LIMIT, "default cap: SWEEP_LIMIT moved");
  strictEqual(r.pending, 1, "default cap: one left");
  strictEqual(r.pendingComplete, true);
  // A clock one millisecond short of the budget lets the pass finish; one at the budget stops it at once.
  const clock = (later) => { let first = true; return () => (first ? ((first = false), T) : T + later); };
  const inTime = await sweep(deps(store(files()), { now: clock(SWEEP_BUDGET_MS - 1) }), { mode: "on" });
  strictEqual(inTime.pendingComplete, true, "default budget: 1 ms short of SWEEP_BUDGET_MS finishes");
  strictEqual(inTime.moved, 7);
  const late = await sweep(deps(store(files()), { now: clock(SWEEP_BUDGET_MS) }), { mode: "on" });
  strictEqual(late.pendingComplete, false, "default budget: SWEEP_BUDGET_MS stops the pass");
  strictEqual(late.moved, 0);
}
// The figures a reader is told, held to the code: README (cap, time, age), the page's notice (age), and
// the route's maxDuration, which has to leave room after the budget.
{
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const readme = read("README.md");
  const figures = /moves at most (\d+) files a run and stops after (\d+) seconds/.exec(readme);
  ok(figures, "README: the sentence with the cap and the time is gone or reworded; update this check with it");
  strictEqual(Number(figures[1]), SWEEP_LIMIT, "README cap is SWEEP_LIMIT");
  strictEqual(Number(figures[2]) * 1000, SWEEP_BUDGET_MS, "README time is SWEEP_BUDGET_MS");
  const hours = SWEEP_MAX_AGE_MS / 3_600_000;
  ok(readme.includes(`every file older than ${hours} hours`), `README: "every file older than ${hours} hours"`);
  ok(read("app/files-panel.tsx").includes(`files at least ${hours} hours old`), `page notice: "files at least ${hours} hours old"`);
  const max = /export const maxDuration = (\d+);/.exec(read("app/api/cron/filelayer-jobs/route.ts"));
  ok(max && Number(max[1]) * 1000 > SWEEP_BUDGET_MS, "route maxDuration leaves room after the sweep budget");
}
console.log("smoke: demo sweep ok");
