// Words and list states the file panel shows, kept apart so scripts/ci-smoke.mjs can check them without a browser.

// "1 download", "2 downloads", with a no-break space so the number and its word stay together.
export const downloads = (n: number) => `${n}\u00a0${n === 1 ? "download" : "downloads"}`;

// A busy button keeps its label and adds an ellipsis: "Move to trash…".
export const busyLabel = (label: string, busy: boolean) => (busy ? `${label}\u2026` : label);

// What the file list shows. Loading only before the first answer and while nothing has failed;
// if the first list fails, the error and a way to try again, never a Loading that does not end.
export type ListState = "loading" | "failed" | "empty" | "files";
export const listState = (files: readonly unknown[] | null, error: string | null): ListState =>
  files === null ? (error === null ? "loading" : "failed") : files.length === 0 ? "empty" : "files";
