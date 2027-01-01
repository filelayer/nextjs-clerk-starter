// Words the file panel shows, kept apart so scripts/ci-smoke.mjs can check them without a browser.

// "1 download", "2 downloads", with a no-break space so the number and its word stay together.
export const downloads = (n: number) => `${n}\u00a0${n === 1 ? "download" : "downloads"}`;

// A busy button keeps its label and adds an ellipsis: "Move to trash…".
export const busyLabel = (label: string, busy: boolean) => (busy ? `${label}\u2026` : label);
