import { clerkClient } from "@clerk/nextjs/server";
import { fl, ROLES } from "@/lib/filelayer";
import { cronResponse } from "@/lib/cron";
import { sweep, type Actor } from "@/lib/demo-sweep";

// Called on a schedule (vercel.json crons) with Authorization: Bearer <CRON_SECRET>.
// Outside the handler's mount, with no resolveActor: the secret is the only way in (lib/cron.ts).
// The demo sweep stops after 45 s with more: true, inside this limit.
export const maxDuration = 60;

const PAGE = 100;

// Every organization and member of this app's Clerk instance (the one CLERK_SECRET_KEY belongs to),
// oldest first, so one created during a pass does not shift the pages.
async function* organizations() {
  const clerk = await clerkClient();
  for (let offset = 0; ; offset += PAGE) {
    const { data } = await clerk.organizations.getOrganizationList({ limit: PAGE, offset, orderBy: "+created_at" });
    for (const org of data) yield org.id;
    if (data.length < PAGE) return;
  }
}

async function* members(organizationId: string) {
  const clerk = await clerkClient();
  for (let offset = 0; ; offset += PAGE) {
    const { data } = await clerk.organizations.getOrganizationMembershipList({ organizationId, limit: PAGE, offset });
    for (const m of data) {
      const user = m.publicUserData?.userId;
      if (user) yield { user, role: Object.hasOwn(ROLES, m.role) ? ROLES[m.role] : null };
    }
    if (data.length < PAGE) return;
  }
}

export async function GET(request: Request) {
  return cronResponse(request, process.env, {
    sweep: (mode) =>
      sweep(
        {
          organizations,
          members,
          list: (actor: Actor, cursor) => fl.files.list({ actor, limit: PAGE, ...(cursor ? { cursor } : {}) }),
          trash: (actor: Actor, fileId) => fl.files.delete(fileId, { actor }),
        },
        { mode },
      ),
    jobs: async () => {
      const { purged, expired, orphans } = await fl.jobs.run();
      return { purged, expired, orphans };
    },
  });
}
