// DEMO=1 is for a public demo: files up to 1 MiB, share links that last one day at most, and
// deleted files purged from the trash after one day instead of 30.
// Read once, when lib/filelayer.ts is first loaded. Without DEMO=1, Filelayer's defaults apply.
// Any other non-empty value (DEMO=true, DEMO=yes) leaves the limits off, and says so in one line.
export function demoSettings(
  env: Record<string, string | undefined> = process.env,
  warn: (line: string) => void = console.warn,
) {
  if (env.DEMO === "1") return { maxUploadBytes: 1048576, linkLifetimeDefault: "1d", linkLifetimeMax: "1d", trashRetention: "1d" };
  if (env.DEMO) warn(`DEMO=${JSON.stringify(env.DEMO)} does nothing: only DEMO=1 turns the demo limits on.`);
  return undefined;
}
