import { auth } from "@clerk/nextjs/server";
import { CreateOrganization } from "@clerk/nextjs";
import { FilesPanel } from "./files-panel";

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

  // DEMO=1 on Managed: files older than 24 hours are moved to the trash once a day (app/api/cron), so say so.
  const sweeps = process.env.DEMO === "1" && Boolean(process.env.FILELAYER_API_KEY);
  return <FilesPanel canReadAudit={orgRole === "org:admin"} sweeps={sweeps} />;
}
