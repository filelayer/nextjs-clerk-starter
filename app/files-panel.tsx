"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient, type AuditEvent, type FileObject, type Share } from "filelayer/client";

// The browser client talks to the handler mounted at /api/filelayer. Every call carries the
// Clerk session cookie; the server decides who is asking (lib/filelayer.ts, resolveActor).
const fl = createClient();

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// 1.5 KiB, with a no-break space so the number and its unit stay on one line.
const kib = (bytes: number) => `${(bytes / 1024).toFixed(1)}\u00a0KiB`;

const button = "whitespace-nowrap rounded border px-2 py-1 disabled:opacity-50";

export function FilesPanel({ canReadAudit, sweeps = false }: { canReadAudit: boolean; sweeps?: boolean }) {
  const [files, setFiles] = useState<FileObject[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [access, setAccess] = useState<"workspace" | "private">("workspace");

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

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h1 className="text-2xl font-semibold">Files of this organization</h1>
        {sweeps && <p className="text-sm opacity-70">This is a public demo: once a day, files at least 24 hours old are moved to the trash and then deleted. That usually takes two to three days from upload, and can take longer. While you are a member of this organization, this includes your files.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <input type="file" aria-label="Upload a file" disabled={progress !== null} onChange={(e) => void upload(e.currentTarget)} className="text-sm" />
          <label className="text-sm">
            Visible to{" "}
            <select value={access} onChange={(e) => setAccess(e.target.value as "workspace" | "private")} className="rounded border px-1 py-0.5">
              <option value="workspace">everyone in the organization</option>
              <option value="private">only me</option>
            </select>
          </label>
          <span className="text-sm tabular-nums" aria-live="polite">{progress && `Uploading\u2026 ${progress}`}</span>
        </div>
        <p className="text-sm text-red-600" role="alert">{error}</p>
      </section>

      <ul className="divide-y divide-black/10 rounded border border-black/10 dark:divide-white/15 dark:border-white/15">
        {files.length === 0 && <li className="p-4 text-sm opacity-70">No files yet.</li>}
        {files.map((f) => (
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
  const [busy, setBusy] = useState(false);
  // Revoking cannot be undone, so it asks once more, in place.
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      onError(message(e));
    } finally {
      setBusy(false);
    }
  }

  const loadShares = () => run(async () => setShares(await fl.files.shares(file.id)));

  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">{file.name}</div>
          <div className="text-xs opacity-70">
            {kib(file.size)} · {file.access === "private" ? "only the uploader" : "the organization"} · {new Date(file.createdAt).toLocaleString()}
          </div>
        </div>
        <div className="flex gap-2 text-sm">
          <button className={button} disabled={busy} onClick={() =>
              run(async () => {
                // Same tab, not window.open: after the await it is no longer a click, and browsers block popups.
                // The file is served as an attachment, so the page stays where it is.
                window.location.assign((await fl.files.downloadUrl(file.id)).url);
              })
            }
          >
            Download
          </button>
          <button
            className={button}
            disabled={busy}
            onClick={() =>
              run(async () => {
                // A link anyone can open, for 7 days, until you revoke it.
                const share = await fl.files.share(file.id, { expiresIn: "7d" });
                setNewUrl(share.url ?? null);
                setCopied(false);
                await loadShares();
              })
            }
          >
            Share link
          </button>
          <button className={button} disabled={busy} onClick={loadShares}>
            Links
          </button>
          {/* Trash keeps the file until it is purged, so this needs no second question. */}
          <button className={button} disabled={busy} onClick={() => run(async () => { await fl.files.delete(file.id); await onChange(); })}>
            Move to trash
          </button>
        </div>
      </div>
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
                <span translate="no">{s.id}</span> · {s.active ? `active until ${s.expiresAt ? new Date(s.expiresAt).toLocaleString() : "revoked"}` : "not active"} · {s.downloadCount} downloads
              </span>
              {s.active && confirmRevoke !== s.id && (
                <button className={button} disabled={busy} onClick={() => setConfirmRevoke(s.id)}>
                  Revoke
                </button>
              )}
              {s.active && confirmRevoke === s.id && (
                <>
                  <span>Anyone holding the link loses access. Revoke?</span>
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => run(async () => { await fl.files.unshare(s.id); setConfirmRevoke(null); await loadShares(); })}
                  >
                    Yes, revoke
                  </button>
                  <button className={button} disabled={busy} onClick={() => setConfirmRevoke(null)}>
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
          {loading ? "Loading\u2026" : "Show the last 20"}
        </button>
      </div>
      <p className="text-sm text-red-600" role="alert">{error}</p>
      {events && events.length === 0 && <p className="text-xs opacity-70">Nothing recorded yet.</p>}
      {events && events.length > 0 && (
        <div className="overflow-x-auto">
        <table className="w-full text-left text-xs tabular-nums">
          <thead>
            <tr>
              <th>When</th>
              <th>What</th>
              <th>Decision</th>
              <th>Who</th>
              <th>File</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className="border-t border-black/10 dark:border-white/15">
                <td>{new Date(e.at).toLocaleString()}</td>
                <td>{e.action}</td>
                <td>{e.decision}{e.reason ? ` (${e.reason})` : ""}</td>
                <td>{e.external ? "another workspace" : e.actor ?? (e.shareId ? `link ${e.shareId}` : "a link")}</td>
                <td translate="no">{e.fileId ?? (e.private ? "a private file" : "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </section>
  );
}
