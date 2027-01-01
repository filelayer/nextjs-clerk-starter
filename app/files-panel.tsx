"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient, type AuditEvent, type FileObject, type Share } from "filelayer/client";
import { busyLabel, downloads, listState } from "@/lib/labels";

// The browser client talks to the handler mounted at /api/filelayer. Every call carries the
// Clerk session cookie; the server decides who is asking (lib/filelayer.ts, resolveActor).
const fl = createClient();

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// 1.5 KiB, with a no-break space so the number and its unit stay on one line.
const kib = (bytes: number) => `${(bytes / 1024).toFixed(1)}\u00a0KiB`;

// At least 44 px tall on touch screens, the usual size from the sm breakpoint up.
const button = "min-h-11 whitespace-nowrap rounded border px-2 py-1 disabled:opacity-50 sm:min-h-0";

export function FilesPanel({ canReadAudit, sweeps = false }: { canReadAudit: boolean; sweeps?: boolean }) {
  // null until the first answer, so an empty list is never shown while it is still loading.
  const [files, setFiles] = useState<FileObject[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [access, setAccess] = useState<"workspace" | "private">("workspace");
  const [retrying, setRetrying] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setFiles((await fl.files.list({ limit: 50 })).files);
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, []);

  // The first list, when the panel opens. After an upload or a change, refresh() lists again.
  useEffect(() => {
    let live = true;
    fl.files.list({ limit: 50 }).then(
      (page) => live && setFiles(page.files),
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, []);

  async function upload(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    try {
      // The bytes go straight to storage; the server only signs the upload.
      await fl.files.upload(file, { access, onProgress: (sent, total) => setProgress(`${Math.round((sent / total) * 100)}%`) });
      input.value = "";
      await refresh();
    } catch (e) {
      setError(message(e));
    } finally {
      setProgress(null);
    }
  }

  const state = listState(files, error);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Files of this organization</h1>
        {sweeps && <p className="text-sm opacity-70">This is a public demo: once a day, files at least 24 hours old are moved to the trash and then deleted. That usually takes two to three days from upload, and can take longer. While you are a member of this organization, this includes your files.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <input type="file" aria-label="Upload a file" disabled={progress !== null} onChange={(e) => void upload(e.currentTarget)} className="text-base sm:text-sm" />
          <label className="text-sm">
            Visible to{" "}
            <select value={access} onChange={(e) => setAccess(e.target.value as "workspace" | "private")} className="rounded border px-1 py-0.5 text-base sm:text-sm">
              <option value="workspace">everyone in the organization</option>
              <option value="private">only me</option>
            </select>
          </label>
          <span className="text-sm tabular-nums" aria-live="polite">{progress && `Uploading\u2026 ${progress}`}</span>
        </div>
        <p className="text-sm text-red-600" role="alert">{error}</p>
      </section>

      <ul className="divide-y divide-black/10 rounded border border-black/10 dark:divide-white/15 dark:border-white/15">
        {state === "loading" && <li className="p-4 text-sm opacity-70" role="status">Loading…</li>}
        {state === "failed" && (
          <li className="flex flex-wrap items-center gap-2 p-4 text-sm">
            <span className="opacity-70">The list did not load.</span>
            <button
              className={button}
              disabled={retrying}
              onClick={async () => {
                setRetrying(true);
                await refresh();
                setRetrying(false);
              }}
            >
              {busyLabel("Try again", retrying)}
            </button>
          </li>
        )}
        {state === "empty" && <li className="p-4 text-sm opacity-70">No files yet.</li>}
        {files?.map((f) => (
          <FileRow key={f.id} file={f} onChange={refresh} onError={setError} />
        ))}
      </ul>

      {canReadAudit && <AuditPanel />}
    </div>
  );
}

function FileRow({ file, onChange, onError }: { file: FileObject; onChange: () => Promise<void>; onError: (m: string) => void }) {
  const [shares, setShares] = useState<Share[] | null>(null);
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // One action at a time per row: a second click on Share link would make a second link.
  // It holds the name of the running action, whose button then says so.
  const [busy, setBusy] = useState<string | null>(null);
  // Revoking cannot be undone, and the trash revokes the file's links for good, so both ask once more, in place.
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [confirmTrash, setConfirmTrash] = useState(false);

  async function run(name: string, action: () => Promise<unknown>) {
    setBusy(name);
    try {
      await action();
    } catch (e) {
      onError(message(e));
    } finally {
      setBusy(null);
    }
  }

  const fetchShares = async () => setShares(await fl.files.shares(file.id));
  const loadShares = () => run("links", fetchShares);

  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="break-all font-medium">{file.name}</div>
          <div className="text-xs opacity-70">
            {kib(file.size)} · {file.access === "private" ? "only the uploader" : "the organization"} · {new Date(file.createdAt).toLocaleString()}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <button className={button} disabled={busy !== null} onClick={() =>
              run("download", async () => {
                // Same tab, not window.open: after the await it is no longer a click, and browsers block popups.
                // The file is served as an attachment, so the page stays where it is.
                window.location.assign((await fl.files.downloadUrl(file.id)).url);
              })
            }
          >
            {busyLabel("Download", busy === "download")}
          </button>
          <button
            className={button}
            disabled={busy !== null}
            onClick={() =>
              run("share", async () => {
                // A link anyone can open, for 7 days, until you revoke it.
                const share = await fl.files.share(file.id, { expiresIn: "7d" });
                setNewUrl(share.url ?? null);
                setCopied(false);
                await fetchShares();
              })
            }
          >
            {busyLabel("Share link", busy === "share")}
          </button>
          <button className={button} disabled={busy !== null} onClick={loadShares}>
            {busyLabel("Links", busy === "links")}
          </button>
          {!confirmTrash && (
            <button className={button} disabled={busy !== null} onClick={() => setConfirmTrash(true)}>
              Move to trash
            </button>
          )}
        </div>
      </div>
      {confirmTrash && (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            The file goes to the trash and its share links stop working for good.
            {file.access === "public" && " It also stops being served publicly."}
          </span>
          <button
            className={button}
            disabled={busy !== null}
            onClick={() => run("trash", async () => { await fl.files.delete(file.id); setConfirmTrash(false); await onChange(); })}
          >
            {busyLabel("Move to trash", busy === "trash")}
          </button>
          <button className={button} disabled={busy !== null} onClick={() => setConfirmTrash(false)}>
            Cancel
          </button>
        </p>
      )}
      {newUrl && (
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <span>New link, shown only now:</span>
          <a className="break-all underline" href={newUrl} target="_blank" rel="noreferrer" translate="no">{newUrl}</a>
          <button
            className={button}
            onClick={() =>
              navigator.clipboard.writeText(newUrl).then(
                () => setCopied(true),
                (e) => onError(message(e)),
              )
            }
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </p>
      )}
      {shares && (
        <ul className="space-y-1 text-xs">
          {shares.length === 0 && <li className="opacity-70">No links.</li>}
          {shares.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <span className="tabular-nums">
                <span translate="no">{s.id}</span> · {s.active ? `active until ${s.expiresAt ? new Date(s.expiresAt).toLocaleString() : "revoked"}` : "not active"} · {downloads(s.downloadCount)}
              </span>
              {s.active && confirmRevoke !== s.id && (
                <button className={button} disabled={busy !== null} onClick={() => setConfirmRevoke(s.id)}>
                  Revoke
                </button>
              )}
              {s.active && confirmRevoke === s.id && (
                <>
                  <span>Anyone holding the link loses access. Revoke?</span>
                  <button
                    className={button}
                    disabled={busy !== null}
                    onClick={() => run("revoke", async () => { await fl.files.unshare(s.id); setConfirmRevoke(null); await fetchShares(); })}
                  >
                    {busyLabel("Yes, revoke", busy === "revoke")}
                  </button>
                  <button className={button} disabled={busy !== null} onClick={() => setConfirmRevoke(null)}>
                    Keep it
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

// Admins read the organization's record of access: allowed and refused calls, with ids only.
function AuditPanel() {
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setEvents((await fl.audit.list({ limit: 20 })).events);
      setError(null);
    } catch (e) {
      setError(message(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-2">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold">Record of access</h2>
        <button className={`${button} text-sm`} disabled={loading} onClick={() => void load()}>
          {busyLabel("Show the last 20", loading)}
        </button>
      </div>
      <p className="text-sm text-red-600" role="alert">{error}</p>
      {events && events.length === 0 && <p className="text-xs opacity-70">Nothing recorded yet.</p>}
      {events && events.length > 0 && (
        <div className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead>
            <tr>
              <th className="px-2 py-1">When</th>
              <th className="px-2 py-1">What</th>
              <th className="px-2 py-1">Decision</th>
              <th className="px-2 py-1">Who</th>
              <th className="px-2 py-1">File</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className="border-t border-black/10 dark:border-white/15">
                <td className="px-2 py-1">{new Date(e.at).toLocaleString()}</td>
                <td className="px-2 py-1">{e.action}</td>
                <td className="px-2 py-1">{e.decision}{e.reason ? ` (${e.reason})` : ""}</td>
                <td className="px-2 py-1">{e.external ? "another workspace" : e.actor ?? (e.shareId ? `link ${e.shareId}` : "a link")}</td>
                <td className="px-2 py-1" translate="no">{e.fileId ?? (e.private ? "a private file" : "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </section>
  );
}
