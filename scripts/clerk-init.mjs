// Sets up Clerk for local development without a Clerk account: `npx clerk@4.8.0 init --accountless`.
// It creates a Clerk development application that belongs to no account yet, writes its keys to
// .env.local (ignored by git) and keeps its record in .clerk/ (ignored too). It also adds the
// sign-in and sign-up pages under app/ and may update package-lock.json. Nothing runs until you
// answer yes here, and Clerk asks once more before it writes anything.
// Run by you, never by the Codespace on start: it creates something at Clerk.
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";

const CLERK_CLI = "clerk@4.8.0";
const rl = createInterface({ input: process.stdin, output: process.stdout });
console.log(`This runs: npx -y ${CLERK_CLI} init --accountless --framework next`);
console.log("It creates a Clerk development application with no account and writes its keys to .env.local.");
const answer = (await rl.question("Continue? [y/N] ")).trim().toLowerCase();
rl.close();
if (answer !== "y" && answer !== "yes") {
  console.log("Nothing done.");
  process.exit(0);
}
const run = spawnSync("npx", ["-y", CLERK_CLI, "init", "--accountless", "--framework", "next"], { stdio: "inherit" });
process.exit(run.status ?? 1);
