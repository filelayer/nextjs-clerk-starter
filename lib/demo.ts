// DEMO=1 is for a public demo: files up to 1 MiB, and share links that last one day at most.
// Read once, when the server starts. Without DEMO=1, Filelayer's defaults apply.
export function demoSettings(env: Record<string, string | undefined> = process.env) {
  return env.DEMO === "1"
    ? { maxUploadBytes: 1048576, linkLifetimeDefault: "1d", linkLifetimeMax: "1d" }
    : undefined;
}
