import { createHash, timingSafeEqual } from "node:crypto";
import type { SweepResult } from "./demo-sweep";

// What app/api/cron/filelayer-jobs answers, with its work passed in so it can be tested without a network.
// - Managed without DEMO=1: the service runs the jobs itself, every hour; 204 and nothing else.
// - Otherwise the request must carry Authorization: Bearer <CRON_SECRET>, or 401 and nothing runs.
// - Managed with DEMO=1: the demo sweep (lib/demo-sweep.ts), dry unless DEMO_SWEEP=on.
// - Self-hosted: jobs.run.
// Nothing from the request reaches the work, and the answer is counts alone.
export async function cronResponse(
  request: Request,
  env: Record<string, string | undefined>,
  work: { sweep: (mode: "dry" | "on") => Promise<SweepResult>; jobs: () => Promise<Record<string, unknown>> },
): Promise<Response> {
  const managed = Boolean(env.FILELAYER_API_KEY);
  const demo = env.DEMO === "1";
  if (managed && !demo) return new Response(null, { status: 204, headers: { "x-filelayer-cron": "managed" } });
  const secret = env.CRON_SECRET;
  // Compared as hashes of equal length, in constant time.
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const given = digest(request.headers.get("authorization") ?? "");
  if (!secret || !timingSafeEqual(given, digest(`Bearer ${secret}`))) {
    // The header tells npx filelayer check this 401 is the route's, not a middleware's.
    return new Response(null, { status: 401, headers: { "x-filelayer-cron": "refused" } });
  }
  if (managed) {
    const result = await work.sweep(env.DEMO_SWEEP === "on" ? "on" : "dry");
    console.log(`demo sweep: ${JSON.stringify(result)}`);
    return Response.json(result, { headers: { "x-filelayer-cron": "demo-sweep" } });
  }
  return Response.json(await work.jobs());
}
