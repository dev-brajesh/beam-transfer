"use client";

import { CopyButton } from "@/components/ui/CopyButton";
import { Countdown } from "@/components/ui/Countdown";
import { FileIcon } from "@/components/ui/FileIcon";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { formatBytes, plural } from "@/lib/format";

/** A transfer as `/api/receive` describes it. */
export interface CodeLookupTransfer {
  id: string;
  payloadType: "file" | "text";
  content: string | null;
  status: string;
  expiresAt: string;
  serverNow: string;
  downloadCount: number;
  totalSize: number;
  files: { id: string; name: string; size: number; mimeType: string }[];
}

/** http(s) only: never turn a pasted `javascript:` or `data:` string into a clickable link. */
function safeHref(href: string): string | null {
  try {
    const url = new URL(href);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** A bare domain such as `example.com/page` (letters-only TLD, so "3.14" is not mistaken for one). */
const BARE_ADDRESS = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;

/**
 * If the whole message is one link, returns the URL to open. A missing scheme
 * (`example.com`) is completed with https://. Returns null for ordinary text.
 */
export function asUrl(text: string): string | null {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  const direct = safeHref(value);
  if (direct) return direct;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value) && BARE_ADDRESS.test(value)) return safeHref(`https://${value}`);
  return null;
}

/** Splits a message into text and link parts so links inside it are clickable too. */
function splitMessage(text: string): Array<{ text: string; href?: string }> {
  const parts: Array<{ text: string; href?: string }> = [];
  const regex = /https?:\/\/[^\s]+|www\.[^\s]+/gi;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    // Punctuation right after a link ("see this.") belongs to the sentence, not the link.
    const raw = match[0];
    const trimmedLink = raw.replace(/[.,;:!?)\]}'"]+$/, "");
    if (match.index > cursor) parts.push({ text: text.slice(cursor, match.index) });
    const href = safeHref(/^https?:\/\//i.test(trimmedLink) ? trimmedLink : `https://${trimmedLink}`);
    parts.push(href ? { text: trimmedLink, href } : { text: raw });
    cursor = match.index + trimmedLink.length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) });
  return parts;
}

const linkClass = "break-all font-medium text-signal-600 underline decoration-signal-200 underline-offset-4 hover:text-signal-700";

/** A message or link received with a 6-digit code. */
export function TextResult({ text, expiresAt, anchor, onReset }: { text: string; expiresAt: string; anchor?: string | null; onReset: () => void }) {
  const link = asUrl(text);
  const parts = link ? [] : splitMessage(text);

  return (
    <div className="animate-pop flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-mint-100 text-mint-600">
            <Icon name="check" className="h-5 w-5" strokeWidth={3} />
          </span>
          <div>
            <p className="font-semibold text-ink-950">{link ? "Link received" : "Message received"}</p>
            <p className="text-sm text-ink-500">Sent with a 6-digit code</p>
          </div>
        </div>
        <Countdown expiresAt={expiresAt} anchor={anchor} compact />
      </div>

      <div className="rounded-2xl border border-signal-200 bg-signal-50 p-4">
        {link ? (
          <a href={link} target="_blank" rel="noopener noreferrer" className={`block break-all text-base leading-relaxed ${linkClass}`}>
            {text}
          </a>
        ) : (
          <p className="whitespace-pre-wrap break-words text-base leading-relaxed text-ink-900">
            {parts.map((part, index) =>
              part.href ? (
                <a key={index} href={part.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {part.text}
                </a>
              ) : (
                <span key={index}>{part.text}</span>
              ),
            )}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer" className="btn btn-primary btn-lg flex-1">
            <Icon name="external" className="h-5 w-5" /> Open link
          </a>
        )}
        <CopyButton text={text} label="Copy to clipboard" className="btn btn-outline btn-lg flex-1" />
      </div>

      <button type="button" className="text-center text-sm font-medium text-ink-500 transition-colors hover:text-ink-900" onClick={onReset}>
        Enter another code
      </button>
    </div>
  );
}

/** Files that are stored on the server under this code (rather than sent device-to-device). */
export function StoredFileList({
  transfer,
  onReset,
  onDownload,
}: {
  transfer: CodeLookupTransfer;
  onReset: () => void;
  /** Called when the visitor starts downloading, so this tab's history can show it as received. */
  onDownload?: () => void;
}) {
  const toast = useToast();
  const many = transfer.files.length > 1;
  return (
    <div className="animate-pop flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-mint-100 text-mint-600">
            <Icon name="check" className="h-5 w-5" strokeWidth={3} />
          </span>
          <div>
            <p className="font-semibold text-ink-950">Files ready</p>
            <p className="tabular text-sm text-ink-500">
              {transfer.files.length} {plural(transfer.files.length, "file")} · {formatBytes(transfer.totalSize)}
            </p>
          </div>
        </div>
        <Countdown expiresAt={transfer.expiresAt} anchor={transfer.serverNow} compact />
      </div>

      <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white">
        {transfer.files.map((file) => (
          <li key={file.id} className="flex items-center gap-3 px-3.5 py-2.5">
            <FileIcon mimeType={file.mimeType} name={file.name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink-900">{file.name}</p>
              <p className="tabular text-xs text-ink-500">{formatBytes(file.size)}</p>
            </div>
            {many && (
              <a
                href={`/api/transfers/${transfer.id}/files/${file.id}`}
                onClick={() => onDownload?.()}
                className="rounded-lg p-2 text-ink-500 transition-colors hover:bg-signal-50 hover:text-signal-600"
                aria-label={`Download ${file.name}`}
                title="Download this file"
              >
                <Icon name="download" className="h-4 w-4" />
              </a>
            )}
          </li>
        ))}
      </ul>

      <a
        href={`/api/transfers/${transfer.id}/download-all`}
        className="btn btn-primary btn-lg w-full"
        onClick={() => {
          onDownload?.();
          toast.info("Download started", many ? "Your files are being packaged as a ZIP." : undefined);
        }}
      >
        <Icon name="download" className="h-5 w-5" />
        {many ? "Download all (.zip)" : "Download file"}
      </a>

      <button type="button" className="text-center text-sm font-medium text-ink-500 transition-colors hover:text-ink-900" onClick={onReset}>
        Enter another code
      </button>
    </div>
  );
}
