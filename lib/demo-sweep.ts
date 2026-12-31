// DEMO=1 on Filelayer Managed: once a day, move to the trash every file older than 24 hours, in every
// organization of this app's Clerk instance. With trashRetention "1d" (lib/demo.ts) the trash then purges
// them a day later. Nothing here deletes for good: files.delete is the trash.
//
// It acts as each member, on that member's own files, because an admin does not see other members'
// private files (adminPrivateAccess "none", Filelayer's default). The organization's first admin or owner
// also takes every file it can see whose uploader is not a member with a role here: no uploader, someone
// who left, or a Clerk role the app does not map.
//
// LIMIT: private files of someone who left the organization, of a member whose role is not mapped, of a
// deleted user or of a deleted organization are not reached by any member this sweep can act as, so they
// stay; so do private files with no uploader. Filelayer's weekly read of the demo project's storage (files alive past 48 hours)
// is what watches for them.
//
// Dry unless told otherwise: mode "on" moves files, "dry" only counts. At most `limit` files a pass, and
// it stops before `budgetMs`; either way it says more: true and the next pass goes on. Past the cap it
// keeps listing, within the budget, only to count what is left (pending).

export type Role = "viewer" | "member" | "admin" | "owner";
export type Actor = { user: string; workspace: string; role: Role };
export type SweepFile = { id: string; uploadedBy: string | null; createdAt: string };

export type SweepDeps = {
  organizations: () => AsyncIterable<string>;
  members: (organization: string) => AsyncIterable<{ user: string; role: Role | null }>;
  list: (actor: Actor, cursor: string | undefined) => Promise<{ files: SweepFile[]; nextCursor: string | null }>;
  trash: (actor: Actor, fileId: string) => Promise<void>;
  now?: () => number;
};

export type SweepOptions = { mode: "dry" | "on"; limit?: number; budgetMs?: number; maxAgeMs?: number };

// Counts only: no names, no file, user or organization ids. perWorkspace is by position (1st, 2nd...).
export type SweepResult = {
  mode: "dry" | "on";
  workspaces: number;
  reviewed: number;
  matched: number;
  moved: number;
  alreadyGone: number;
  failed: number;
  // Old files found past the cap, left for the next pass. pendingComplete false: the time budget ran out
  // before the count finished, so pending is only a floor.
  pending: number;
  pendingComplete: boolean;
  more: boolean;
  perWorkspace: number[];
};

// The README states these three figures, and scripts/demo-sweep-check.mjs holds it to them.
export const SWEEP_LIMIT = 200;

export const SWEEP_BUDGET_MS = 45_000;

export const SWEEP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// A file another pass (or its owner) moved first answers not_found: counted, not a failure.
const gone = (e: unknown) => (e as { code?: unknown } | null)?.code === "not_found";

export async function sweep(deps: SweepDeps, options: SweepOptions): Promise<SweepResult> {
  const now = deps.now ?? Date.now;
  const start = now();
  const limit = options.limit ?? SWEEP_LIMIT;
  const budgetMs = options.budgetMs ?? SWEEP_BUDGET_MS;
  const cutoff = start - (options.maxAgeMs ?? SWEEP_MAX_AGE_MS);
  const result: SweepResult = { mode: options.mode, workspaces: 0, reviewed: 0, matched: 0, moved: 0, alreadyGone: 0, failed: 0, pending: 0, pendingComplete: true, more: false, perWorkspace: [] };
  // Out of time: everything stops, and pending is only what was counted so far.
  const outOfTime = () => {
    if (now() - start >= budgetMs) result.pendingComplete = false;
    return !result.pendingComplete;
  };

  for await (const workspace of deps.organizations()) {
    if (outOfTime()) break;
    result.workspaces++;
    let inWorkspace = 0;
    // All the members first: the first admin or owner takes the files of uploaders not among them.
    const roster: { user: string; role: Role }[] = [];
    for await (const m of deps.members(workspace)) if (m.role) roster.push({ user: m.user, role: m.role });
    const withRole = new Set(roster.map((m) => m.user));
    const steward = roster.find((m) => m.role === "admin" || m.role === "owner")?.user;
    for (const member of roster) {
      if (outOfTime()) break;
      const actor: Actor = { user: member.user, workspace, role: member.role };
      const takesOrphans = member.user === steward;
      let cursor: string | undefined;
      do {
        if (outOfTime()) break;
        const page = await deps.list(actor, cursor);
        cursor = page.nextCursor ?? undefined;
        for (const file of page.files) {
          result.reviewed++;
          const mine = file.uploadedBy === member.user || (takesOrphans && (file.uploadedBy === null || !withRole.has(file.uploadedBy)));
          if (!mine || Date.parse(file.createdAt) >= cutoff) continue;
          if (outOfTime()) break;
          // Past the cap: counted for the next pass, not moved.
          if (result.matched >= limit) {
            result.pending++;
            continue;
          }
          result.matched++;
          inWorkspace++;
          if (options.mode !== "on") continue;
          try {
            await deps.trash(actor, file.id);
            result.moved++;
          } catch (e) {
            if (gone(e)) result.alreadyGone++;
            else result.failed++;
          }
        }
      } while (cursor && result.pendingComplete);
    }
    result.perWorkspace.push(inWorkspace);
  }
  result.more = result.pending > 0 || !result.pendingComplete;
  return result;
}
