"use client";

import { useEffect, useState } from "react";
import { Countdown, useNow } from "@/components/ui/Countdown";
import { FileIcon } from "@/components/ui/FileIcon";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { APP_NAME } from "@/lib/config";
import { formatBytes, plural, timeLeft } from "@/lib/format";
import type { ReceivedTransfer } from "./ReceiveWidget";

/** Public landing page for a share link: file list, downloads, expiry. */
export function LinkReceiver({ initial, token }: { initial: ReceivedTransfer; token: string }) {
  const toast = useToast();
  const [transfer, setTransfer] = useState(initial);

  // Server-clock time: this page flips to "expired" exactly when the server enforces it.
  const now = useNow(1000, transfer.serverNow);
  const live = transfer.status === "active" && !timeLeft(transfer.expiresAt, now).expired;
  const { status } = transfer;

  // Re-check the link every 10 s so the page reflects expiry or a raised download limit.
  useEffect(() => {
    if (status !== "active") return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/link/${encodeURIComponent(token)}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { transfer?: ReceivedTransfer };
        if (!cancelled && data.transfer) setTransfer(data.transfer);
      } catch {
        // Transient network error; the next tick retries.
      }
    }, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [status, token]);

  if (!live) {
    return (
      <div className="card mx-auto max-w-xl p-8 text-center sm:p-10">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-100 text-amber-500">
          <Icon name="clock" className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-2xl font-bold text-ink-950">This link is no longer active</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-500">
          {transfer.statusReason === "limit"
            ? "The sender's download limit was reached, so the files were removed automatically."
            : `Files on ${APP_NAME} are only kept for the chosen period and are deleted automatically afterwards.`}{" "}
          Ask the sender for a fresh link.
        </p>
        <a href="/#send" className="btn btn-primary btn-lg mt-6">
          <Icon name="upload" /> Send your own files
        </a>
      </div>
    );
  }

  const many = transfer.files.length > 1;
  const allUrl = `/api/transfers/${transfer.id}/download-all`;

  return (
    <div className="card mx-auto max-w-2xl overflow-hidden">
      <div className="relative overflow-hidden bg-ink-950 px-6 py-8 text-white sm:px-8">
        <div className="paper-grid absolute inset-0 opacity-[0.12]" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral-200">Incoming transfer</p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
              You've received {transfer.files.length} {plural(transfer.files.length, "file")}
            </h1>
            <p className="tabular mt-1 text-sm text-ink-300">{formatBytes(transfer.totalSize)} in total</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/15">
            <Icon name="clock" className="h-3.5 w-3.5" />{" "}
            <Countdown expiresAt={transfer.expiresAt} anchor={transfer.serverNow} compact className="text-white!" />
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-5 p-6 sm:p-8">
        {transfer.message && (
          <div className="flex items-start gap-3 rounded-2xl bg-signal-50 px-4 py-3">
            <Icon name="message" className="mt-0.5 h-4 w-4 shrink-0 text-signal-600" />
            <p className="text-sm leading-relaxed text-ink-800">{transfer.message}</p>
          </div>
        )}

        <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white">
          {transfer.files.map((file) => (
            <li key={file.id} className="flex items-center gap-3 px-3.5 py-3">
              <FileIcon mimeType={file.mimeType} name={file.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink-900">{file.name}</p>
                <p className="tabular text-xs text-ink-500">{formatBytes(file.size)}</p>
              </div>
              {many && (
                <a
                  href={`/api/transfers/${transfer.id}/files/${file.id}`}
                  className="btn btn-outline btn-sm"
                  aria-label={`Download ${file.name}`}
                >
                  <Icon name="download" className="h-4 w-4" /> <span className="hidden sm:inline">Download</span>
                </a>
              )}
            </li>
          ))}
        </ul>

        <a
          href={allUrl}
          className="btn btn-primary btn-lg w-full sm:w-auto"
          onClick={() => toast.info("Download started", many ? "Your files are being packaged as a ZIP." : undefined)}
        >
          <Icon name="download" className="h-5 w-5" /> {many ? "Download all (.zip)" : "Download file"}
        </a>

        <p className="tabular text-xs text-ink-500">
          {transfer.maxDownloads !== null
            ? `${transfer.downloadCount} of ${transfer.maxDownloads} downloads used`
            : `${transfer.downloadCount} ${plural(transfer.downloadCount, "download")} so far`}{" "}
          · encrypted in transit
        </p>
      </div>
    </div>
  );
}
