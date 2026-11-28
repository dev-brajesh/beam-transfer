"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/ui/CopyButton";
import { Countdown, CountdownRing, useHost, useNow, useOrigin } from "@/components/ui/Countdown";
import { FileIcon } from "@/components/ui/FileIcon";
import { Icon } from "@/components/ui/Icon";
import { QrCode } from "@/components/ui/QrCode";
import { useToast } from "@/components/ui/Toast";
import { DEFAULT_DOWNLOAD_ID, DEFAULT_EXPIRY_ID, DOWNLOAD_OPTIONS, EXPIRY_OPTIONS, KEY_TTL_SECONDS, formatCode } from "@/lib/config";
import { formatBytes, plural, timeLeft } from "@/lib/format";
import { markHistoryDownloaded } from "@/lib/history";

export interface SentTransfer {
  id: string;
  type: "key" | "link";
  key: string | null;
  /** "text" when this transfer is a message or link rather than files. */
  payloadType?: "file" | "text";
  content?: string | null;
  token: string;
  status: string;
  statusReason: string | null;
  message: string | null;
  expiresAt: string;
  expirySeconds: number;
  downloadCount: number;
  maxDownloads: number | null;
  totalSize: number;
  fileCount: number;
  createdAt: string;
  serverNow: string;
  files: { id: string; name: string; size: number; mimeType: string }[];
}

/** The sender's screen after an upload: the code or link to share, plus live status. */
export function SentPanel({ initial }: { initial: SentTransfer }) {
  const router = useRouter();
  const toast = useToast();
  const origin = useOrigin();
  const host = useHost();
  const [transfer, setTransfer] = useState(initial);
  const [expiry, setExpiry] = useState<string>(
    EXPIRY_OPTIONS.find((option) => option.seconds === initial.expirySeconds)?.id ?? DEFAULT_EXPIRY_ID,
  );
  const [downloads, setDownloads] = useState<string>(
    DOWNLOAD_OPTIONS.find((option) => option.value === initial.maxDownloads)?.id ?? DEFAULT_DOWNLOAD_ID,
  );
  const [message, setMessage] = useState(initial.message ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { id, token, status } = transfer;
  const live = status === "active";

  // Server-clock time: the code expires exactly when the server stops accepting it.
  const now = useNow(1000, transfer.serverNow);
  const remaining = timeLeft(transfer.expiresAt, now);
  const usable = live && !remaining.expired;
  const key = transfer.key ?? "";
  const total = transfer.files.reduce((sum, file) => sum + file.size, 0);
  const linkUrl = `${origin}/t/${token}`;

  // Poll so this page shows the moment the other device downloads.
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const response = await fetch(`/api/transfers/${id}?token=${encodeURIComponent(token)}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { owner?: boolean; transfer?: SentTransfer };
        if (!cancelled && data.owner && data.transfer) {
          if (data.transfer.downloadCount > 0) markHistoryDownloaded(data.transfer.id);
          setTransfer(data.transfer);
        }
      } catch {
        // Transient network error; the next tick retries.
      }
    };
    const timer = window.setInterval(tick, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [id, token, live]);

  const saveSettings = async () => {
    setSaving(true);
    try {
      const response = await fetch(`/api/transfers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-transfer-token": token },
        body: JSON.stringify({ expiry, maxDownloads: downloads, message }),
      });
      const data = (await response.json().catch(() => null)) as { transfer?: SentTransfer; error?: { message?: string } } | null;
      if (!response.ok || !data?.transfer) throw new Error(data?.error?.message ?? "Couldn't save the settings.");
      setTransfer(data.transfer);
      toast.success("Link settings saved");
    } catch (err) {
      toast.error("Couldn't save settings", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      const response = await fetch(`/api/transfers/${id}`, { method: "DELETE", headers: { "x-transfer-token": token } });
      if (!response.ok) throw new Error();
      toast.success("Transfer deleted", "The files are no longer available.");
      router.replace("/");
      router.refresh();
    } catch {
      toast.error("Couldn't delete the transfer", "Please try again.");
      setDeleting(false);
    }
  };

  const share = async () => {
    const count = `${transfer.files.length} ${plural(transfer.files.length, "file")}`;
    const text =
      transfer.type === "key"
        ? `I sent you ${count}. Open ${host}, tap Receive and enter the code ${formatCode(key)}.`
        : `I sent you ${count} with a link.`;
    const url = transfer.type === "key" ? `${origin}/receive?key=${key}` : linkUrl;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Beam file transfer", text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`.trim());
      toast.success("Copied", "Paste it into a chat or an email.");
    } catch {
      // The share sheet was dismissed.
    }
  };

  const statusChip = usable ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-100 px-2.5 py-1 text-xs font-bold text-mint-600">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mint-500" /> Active
    </span>
  ) : status === "deleted" ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ink-100 px-2.5 py-1 text-xs font-bold text-ink-600">
      <Icon name="trash" className="h-3.5 w-3.5" /> Deleted
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-500">
      <Icon name="clock" className="h-3.5 w-3.5" /> Expired
    </span>
  );

  const downloadNote = usable && transfer.downloadCount > 0 && (
    <span className="inline-flex animate-pop items-center gap-1.5 rounded-full bg-mint-100 px-2.5 py-1 text-xs font-bold text-mint-600">
      <Icon name="check" className="h-3.5 w-3.5" strokeWidth={3} />
      Downloaded {transfer.downloadCount} {plural(transfer.downloadCount, "time")}
    </span>
  );

  return (
    <div className="flex flex-col gap-6">
      {!usable && (
        <div className="card flex flex-col items-start gap-4 border-amber-200 bg-amber-100/40 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500 text-white">
              <Icon name="clock" className="h-5 w-5" />
            </span>
            <div>
              <p className="font-semibold text-ink-950">
                {status === "deleted" ? "This transfer was deleted" : "This transfer has expired"}
              </p>
              <p className="text-sm leading-relaxed text-ink-600">
                {status === "deleted"
                  ? "The files have been removed from the server."
                  : transfer.statusReason === "limit"
                    ? "The download limit was reached, so the files were removed automatically."
                    : "Codes and links have a limited lifetime. Files are deleted automatically when it ends."}
              </p>
            </div>
          </div>
          <a href="/#send" className="btn btn-secondary shrink-0">
            <Icon name="upload" /> Send again
          </a>
        </div>
      )}

      <div className={transfer.type === "link" && usable ? "grid gap-6 lg:grid-cols-[1.5fr_1fr]" : "grid gap-6"}>
        <section className="card p-5 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-500">
                {transfer.type === "key" ? "Send with a code" : "Share link"}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-ink-950 sm:text-3xl">
                {usable
                  ? transfer.type === "key"
                    ? "Tell the other device this code"
                    : "Your link is ready to share"
                  : status === "deleted"
                    ? "Transfer deleted"
                    : "Transfer expired"}
              </h1>
            </div>
            {statusChip}
          </div>

          {transfer.type === "key" ? (
            <>
              <div className="mt-7 flex flex-col items-center gap-6 sm:flex-row sm:gap-10">
                <div className="flex items-center gap-4 sm:gap-5">
                  {usable && (
                    <div className="hidden sm:block">
                      <CountdownRing expiresAt={transfer.expiresAt} anchor={transfer.serverNow} totalSeconds={KEY_TTL_SECONDS} size={76} stroke={6}>
                        <KeyTimer expiresAt={transfer.expiresAt} anchor={transfer.serverNow} />
                      </CountdownRing>
                    </div>
                  )}
                  <div>
                    <p className="label text-center sm:text-left">6-digit code</p>
                    <div
                      className="flex gap-1 sm:gap-2"
                      role="img"
                      aria-label={`Code ${key.split("").join(", ")}`}
                    >
                      {key.split("").map((digit, index) => (
                        <span
                          key={index}
                          className={`tabular grid h-14 animate-pop place-items-center rounded-tile bg-coral-500 text-2xl font-bold text-white shadow-key sm:h-[72px] sm:text-4xl ${
                            index === 3 ? "ml-1.5 w-9 sm:ml-4 sm:w-14" : "w-9 sm:w-14"
                          }`}
                          style={{ animationDelay: `${index * 60}ms` }}
                        >
                          {digit}
                        </span>
                      ))}
                    </div>
                    {usable && (
                      <p className="mt-2 flex items-center justify-center gap-1 text-sm font-medium text-ink-600 sm:hidden">
                        Code expires in
                        <Countdown expiresAt={transfer.expiresAt} anchor={transfer.serverNow} compact />
                      </p>
                    )}
                  </div>
                </div>
                {usable && (
                  <div className="flex flex-col items-center gap-2">
                    <QrCode value={`${origin || "https://beam.app"}/receive?key=${key}`} size={128} label="QR code: scan on the other device to receive these files" />
                    <p className="text-xs font-medium text-ink-500">Scan on the other device</p>
                  </div>
                )}
              </div>

              {usable && transfer.downloadCount === 0 && (
                <ol className="mt-6 grid gap-2 rounded-2xl bg-ink-50 p-4 text-sm text-ink-700 sm:grid-cols-3 sm:gap-3">
                  {[
                    <>Open <strong className="text-ink-950">{host || "this website"}</strong> on the other device</>,
                    <>Tap <strong className="text-ink-950">Receive</strong></>,
                    <>Type the code <strong className="tabular text-ink-950">{formatCode(key)}</strong></>,
                  ].map((step, index) => (
                    <li key={index} className="flex items-start gap-2.5">
                      <span className="display grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink-950 text-[11px] font-bold text-white">
                        {index + 1}
                      </span>
                      <span className="leading-snug">{step}</span>
                    </li>
                  ))}
                </ol>
              )}
            </>
          ) : (
            <div className="mt-7 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="label">Share link</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    readOnly
                    value={linkUrl}
                    onFocus={(event) => event.target.select()}
                    aria-label="Share link"
                    className="input flex-1 truncate font-mono text-[13px] text-ink-700"
                  />
                  <CopyButton text={linkUrl} label="Copy link" className="btn btn-primary shrink-0" />
                </div>
                {usable && (
                  <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                    <Countdown expiresAt={transfer.expiresAt} anchor={transfer.serverNow} />
                    <span className="tabular inline-flex items-center gap-1.5 text-ink-700">
                      <Icon name="download" className="h-4 w-4" />
                      {transfer.downloadCount}
                      {transfer.maxDownloads !== null ? ` of ${transfer.maxDownloads}` : ""} downloads
                    </span>
                  </div>
                )}
              </div>
              {usable && <QrCode value={linkUrl} size={128} label="QR code for the share link" />}
            </div>
          )}

          {usable && (
            <div className="mt-6 flex flex-wrap gap-2">
              {transfer.type === "key" ? (
                <CopyButton text={key} label="Copy code" className="btn btn-primary" />
              ) : null}
              <button type="button" className="btn btn-outline" onClick={share}>
                <Icon name="share" className="h-4 w-4" /> Share
              </button>
            </div>
          )}

          <div className="mt-7 border-t border-ink-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {transfer.payloadType === "text" ? (
                <p className="max-w-full whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-900">
                  {transfer.content ?? "This message was deleted when its code expired."}
                </p>
              ) : (
                <p className="text-sm font-semibold text-ink-900">
                  {transfer.files.length} {plural(transfer.files.length, "file")} · {formatBytes(total)}
                </p>
              )}
              {downloadNote ||
                (usable && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-coral-500" />
                    Waiting for the other device…
                  </span>
                ))}
            </div>
            <ul className="mt-3 max-h-64 divide-y divide-ink-100 overflow-y-auto rounded-2xl border border-ink-100 bg-white">
              {transfer.files.map((file) => (
                <li key={file.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <FileIcon mimeType={file.mimeType} name={file.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink-900">{file.name}</p>
                    <p className="tabular text-xs text-ink-500">{formatBytes(file.size)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {transfer.type === "link" && (
          <aside className="flex flex-col gap-6">
            {usable && (
              <section className="card p-6">
                <h2 className="text-lg font-bold text-ink-950">Link settings</h2>
                <div className="mt-4 flex flex-col gap-4">
                  <div>
                    <label htmlFor="sent-expiry" className="label">
                      Expires after
                    </label>
                    <select
                      id="sent-expiry"
                      className="input"
                      value={expiry}
                      disabled={saving}
                      onChange={(event) => setExpiry(event.target.value)}
                    >
                      {EXPIRY_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label} from now
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sent-downloads" className="label">
                      Download limit
                    </label>
                    <select
                      id="sent-downloads"
                      className="input"
                      value={downloads}
                      disabled={saving}
                      onChange={(event) => setDownloads(event.target.value)}
                    >
                      {DOWNLOAD_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sent-message" className="label">
                      Message
                    </label>
                    <textarea
                      id="sent-message"
                      className="input min-h-[84px] resize-y"
                      maxLength={200}
                      value={message}
                      disabled={saving}
                      placeholder="Visible to anyone with the link"
                      onChange={(event) => setMessage(event.target.value)}
                    />
                  </div>
                  <button type="button" className="btn btn-primary" onClick={saveSettings} disabled={saving}>
                    <Icon name={saving ? "refresh" : "check"} className={saving ? "animate-spin" : ""} />
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                </div>
              </section>
            )}
          </aside>
        )}
      </div>

      {status !== "deleted" && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {confirmDelete ? (
            <>
              <button type="button" className="btn btn-danger btn-sm" onClick={remove} disabled={deleting}>
                <Icon name={deleting ? "refresh" : "trash"} className={deleting ? "animate-spin" : ""} />
                {deleting ? "Deleting…" : "Yes, delete it"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)} disabled={deleting}>
                Keep it
              </button>
            </>
          ) : (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-400 transition-colors hover:text-rose-500"
              onClick={() => setConfirmDelete(true)}
            >
              <Icon name="trash" className="h-3.5 w-3.5" /> Delete this transfer
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function KeyTimer({ expiresAt, anchor }: { expiresAt: string; anchor: string }) {
  const now = useNow(500, anchor);
  const left = timeLeft(expiresAt, now);
  return (
    <div className="text-center">
      <p className="tabular text-sm font-bold text-ink-900">{left.short}</p>
      <p className="text-[9px] font-semibold uppercase tracking-wider text-ink-400">left</p>
    </div>
  );
}
