import { auth } from "@clerk/nextjs/server";
import { CreateOrganization } from "@clerk/nextjs";
import { FilesPanel } from "./files-panel";
import { sweepMode } from "@/lib/cron";

export default async function Home() {
  const { userId, orgId, orgRole } = await auth();

  if (!userId) {
    return (
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Private files for each organization</h1>
        <p>Sign in, create an organization and upload a file. Only members of that organization see it.</p>
        <p>Share a file with someone outside through a link, take the link back at any time, and see which member or which link opened each file.</p>
      </section>
    );
  }

  // Files belong to an organization (Filelayer calls it a workspace). Without an active
  // organization the file routes answer 401, so ask for one first.
  if (!orgId) {
    return (
      <section className="space-y-4">
        <p>Files belong to an organization. Create one, or pick one in the switcher above.</p>
        <CreateOrganization afterCreateOrganizationUrl="/" />
      </section>
    );
  }

  // Only when the demo sweep really moves files (DEMO=1, Managed, DEMO_SWEEP=on), the page says so.
  const sweeps = sweepMode(process.env) === "on";
  return <FilesPanel canReadAudit={orgRole === "org:admin"} sweeps={sweeps} />;
}
