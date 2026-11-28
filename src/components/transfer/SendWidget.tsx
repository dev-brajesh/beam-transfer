"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { CodeSend } from "@/components/transfer/CodeSend";
import { SendTabs, TextSend, type SendTab } from "@/components/transfer/TextSend";
import { FileIcon } from "@/components/ui/FileIcon";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import {
  CHUNK_MAX_BYTES,
  CHUNK_MIN_BYTES,
  CHUNK_START_BYTES,
  CHUNK_TARGET_SECONDS,
  CODE_MODE,
  DEFAULT_DOWNLOAD_ID,
  DEFAULT_EXPIRY_ID,
  DOWNLOAD_OPTIONS,
  EXPIRY_OPTIONS,
  LIMITS,
  LINK_MODE,
  MAX_MESSAGE_LENGTH,
  MAX_TRANSFER_GB,
  MAX_UPLOAD_RETRIES,
} from "@/lib/config";
import { formatBytes, plural } from "@/lib/format";
import { addHistoryEntry } from "@/lib/history";

type Mode = "key" | "link";
type ItemStatus = "queued" | "uploading" | "done" | "error";

interface QueueItem {
  id: string;
  file: File;
  status: ItemStatus;
  /** Bytes the server has confirmed it holds for this file. */
  sent: number;
}

interface Session {
  id: string;
  token: string;
  uploadUrl: string;
  completeUrl: string;
}

interface UploadHooks {
  cancelled: () => boolean;
  register: (xhr: XMLHttpRequest | null) => void;
  onProgress: (sent: number) => void;
  onSpeed: (bytesPerSecond: number) => void;
}

/** The upload session is unusable (expired, deleted, forbidden). Retrying will not help. */
class FatalUploadError extends Error {}
class CancelledError extends Error {}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** crypto.randomUUID is missing in insecure contexts (plain http), so fall back. */
function uid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Sends one chunk of the server-uploaded (link) transfer and resolves with the
 * number of bytes the server reports it now holds. That number is the source
 * of truth for where the next chunk starts.
 *
 * All metadata travels in the URL rather than in custom headers: some proxies
 * and content filters silently drop unknown request headers.
 */
export function putChunk(
  session: Session,
  index: number,
  offset: number,
  blob: Blob,
  file: File,
  hooks: UploadHooks,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    hooks.register(xhr);
    let lastActivity = performance.now();
    let uploadDone = false;

    // Abort a request that stops making progress so a dead connection can't hang the upload.
    const watchdog = window.setInterval(() => {
      const idleLimit = uploadDone ? 30_000 : 60_000;
      if (performance.now() - lastActivity > idleLimit) xhr.abort();
    }, 5_000);
    const settle = (action: () => void) => {
      window.clearInterval(watchdog);
      hooks.register(null);
      action();
    };

    const query = new URLSearchParams({
      token: session.token,
      index: String(index),
      offset: String(offset),
      size: String(file.size),
    });
    xhr.open("POST", `${session.uploadUrl}?${query.toString()}`);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");

    xhr.upload.onprogress = (event) => {
      lastActivity = performance.now();
      if (event.lengthComputable && event.total > 0) hooks.onProgress(offset + event.loaded);
    };
    xhr.upload.onloadend = () => {
      uploadDone = true;
      lastActivity = performance.now();
    };
    xhr.onload = () => {
      type ChunkResponse = { received?: unknown; error?: { message?: unknown } };
      let body: ChunkResponse | null = null;
      try {
        body = JSON.parse(xhr.responseText) as ChunkResponse;
      } catch {
        body = null;
      }
      const received = typeof body?.received === "number" ? body.received : null;
      const message = typeof body?.error?.message === "string" ? body.error.message : `Upload failed (HTTP ${xhr.status}).`;

      if (xhr.status >= 200 && xhr.status < 300) {
        settle(() => resolve(received ?? offset + blob.size));
        return;
      }
      // The server told us how much it holds: re-align to that and carry on.
      if (received !== null && xhr.status < 500) {
        settle(() => resolve(received));
        return;
      }
      const fatal = xhr.status === 403 || xhr.status === 404 || xhr.status === 410;
      settle(() => reject(fatal ? new FatalUploadError(message) : new Error(message)));
    };
    xhr.onerror = () => settle(() => reject(new Error("Network error.")));
    xhr.ontimeout = () => settle(() => reject(new Error("The connection timed out.")));
    xhr.onabort = () => settle(() => reject(new Error("The connection stalled.")));
    xhr.send(blob);
  });
}

/** Uploads one file chunk by chunk, resuming from `startOffset`. Chunks shrink if the network rejects them. */
export async function uploadFileInChunks(
  session: Session,
  index: number,
  file: File,
  startOffset: number,
  hooks: UploadHooks,
): Promise<void> {
  let offset = clamp(startOffset, 0, file.size);
  let chunkSize = Math.min(CHUNK_START_BYTES, CHUNK_MAX_BYTES);
  /** Largest chunk this connection has shown it accepts. */
  let ceiling = CHUNK_MAX_BYTES;
  let stalled = 0;

  do {
    if (hooks.cancelled()) throw new CancelledError("Upload cancelled.");
    const size = Math.min(chunkSize, file.size - offset);
    const blob = size > 0 ? file.slice(offset, offset + size) : new Blob([]);
    const started = performance.now();
    const expected = offset + size;

    let received: number;
    try {
      received = await putChunk(session, index, offset, blob, file, hooks);
    } catch (err) {
      if (hooks.cancelled()) throw new CancelledError("Upload cancelled.");
      if (err instanceof FatalUploadError) throw err;
      stalled += 1;
      if (stalled > MAX_UPLOAD_RETRIES) {
        throw new Error(`"${file.name}" couldn't be uploaded.`);
      }
      // A gateway that rejects large request bodies is the usual culprit: send smaller
      // pieces for the rest of the file, and never climb back above what has failed.
      ceiling = Math.max(CHUNK_MIN_BYTES, Math.floor(Math.min(chunkSize, ceiling) / 4));
      chunkSize = Math.min(chunkSize, ceiling);
      await sleep(Math.min(6000, 500 * 2 ** Math.min(stalled, 4)));
      continue;
    }
    if (hooks.cancelled()) throw new CancelledError("Upload cancelled.");

    offset = clamp(received, 0, file.size);
    hooks.onProgress(offset);

    if (received < expected) {
      // The server holds less than we thought; resume from its offset.
      stalled += 1;
      if (stalled > MAX_UPLOAD_RETRIES) {
        throw new Error(`"${file.name}" keeps getting interrupted.`);
      }
      await sleep(500);
      continue;
    }
    stalled = 0;

    // Grow the chunk again with measured speed: short requests on slow links, fewer on fast ones.
    const seconds = (performance.now() - started) / 1000;
    if (size > 0 && seconds > 0.05) {
      const bytesPerSecond = size / seconds;
      chunkSize = clamp(Math.round(bytesPerSecond * CHUNK_TARGET_SECONDS), CHUNK_MIN_BYTES, ceiling);
      hooks.onSpeed(bytesPerSecond);
    }
  } while (offset < file.size);
}

async function fetchProgress(session: Session): Promise<{ received: number[] } | null> {
  try {
    const response = await fetch(`${session.uploadUrl}?token=${encodeURIComponent(session.token)}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { received?: unknown };
    return Array.isArray(data.received) ? { received: data.received as number[] } : null;
  } catch {
    return null;
  }
}

export function SendWidget() {
  const router = useRouter();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<Session | null>(null);
  const cancelRef = useRef(false);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const [items, setItems] = useState<QueueItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [mode, setMode] = useState<Mode>("key");
  /** What the Send box is doing: the original file flow, or "Send Link / Message". */
  const [tab, setTab] = useState<SendTab>("file");
  const [expiry, setExpiry] = useState(DEFAULT_EXPIRY_ID);
  const [downloads, setDownloads] = useState(DEFAULT_DOWNLOAD_ID);
  const [message, setMessage] = useState("");
  const [showMessage, setShowMessage] = useState(false);
  const [phase, setPhase] = useState<"idle" | "working">("idle");
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(0);

  const busy = phase === "working";
  const totalSize = items.reduce((sum, item) => sum + item.file.size, 0);
  const sentTotal = items.reduce((sum, item) => sum + item.sent, 0);
  const allDone = items.length > 0 && items.every((item) => item.status === "done");
  const overall = totalSize > 0 ? Math.min(100, Math.round((sentTotal / totalSize) * 100)) : allDone ? 100 : 0;
  const needsResume = paused || items.some((item) => item.status === "error");

  // Leaving mid-upload loses the selected files; warn before that happens.
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const patchItem = (id: string, patch: Partial<QueueItem>) => {
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  /** Give the server back the space of an abandoned upload. */
  const discardSession = () => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    void fetch(`/api/transfers/${session.id}`, {
      method: "DELETE",
      headers: { "x-transfer-token": session.token },
    }).catch(() => undefined);
  };

  /** Any change to the file list or send options invalidates the current upload session. */
  const resetSession = () => {
    if (!sessionRef.current) return;
    discardSession();
    setItems((list) => list.map((item) => ({ ...item, status: "queued" as const, sent: 0 })));
    setPaused(false);
  };

  const addFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (!incoming.length) return;
    if (busy) {
      // Changing the list mid-upload would invalidate the running session.
      toast.info("Upload in progress", "Wait for it to finish, or cancel it, before adding more files.");
      return;
    }
    const room = Math.max(0, LIMITS.maxFiles - items.length);
    let running = totalSize;
    const accepted: QueueItem[] = [];
    let skippedCount = 0;
    let skippedSize = 0;
    for (const file of incoming) {
      if (accepted.length >= room) {
        skippedCount += 1;
        continue;
      }
      if (running + file.size > LIMITS.maxTransferBytes) {
        skippedSize += 1;
        continue;
      }
      running += file.size;
      accepted.push({ id: uid(), file, sent: 0, status: "queued" });
    }
    if (skippedCount) {
      toast.error(`Up to ${LIMITS.maxFiles} files per transfer`, `${skippedCount} file${skippedCount === 1 ? "" : "s"} weren't added.`);
    }
    if (skippedSize) {
      toast.error(`${MAX_TRANSFER_GB} GB per transfer`, `${skippedSize} file${skippedSize === 1 ? "" : "s"} didn't fit.`);
    }
    if (accepted.length) {
      resetSession();
      setItems((list) => [...list, ...accepted]);
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (event.dataTransfer.files?.length) addFiles(event.dataTransfer.files);
  };

  const onInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) addFiles(event.target.files);
    event.target.value = "";
  };

  const removeItem = (id: string) => {
    if (busy) return;
    resetSession();
    setItems((list) => list.filter((item) => item.id !== id));
  };

  const chooseMode = (next: Mode) => {
    if (busy || next === mode) return;
    resetSession();
    setMode(next);
  };

  const editFiles = () => {
    resetSession();
    setItems([]);
    window.setTimeout(() => inputRef.current?.click(), 50);
  };

  const cancel = () => {
    cancelRef.current = true;
    xhrRef.current?.abort();
  };

  const start = async () => {
    if (busy) return;
    if (!items.length) {
      toast.info("Add files first", "Drag & drop files or tap the box to choose some.");
      inputRef.current?.click();
      return;
    }
    const snapshot = items;
    cancelRef.current = false;
    setPhase("working");
    setPaused(false);
    setSpeed(0);

    try {
      let session = sessionRef.current;
      const sentStart = snapshot.map((item) => item.sent);

      if (!session) {
        const response = await fetch("/api/transfers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "link",
            files: snapshot.map((item) => ({
              name: item.file.name,
              size: item.file.size,
              mimeType: item.file.type || "application/octet-stream",
            })),
            message: showMessage ? message : "",
            expiry,
            maxDownloads: downloads,
          }),
        });
        const data = (await response.json().catch(() => null)) as
          | { transfer?: { id: string; token: string }; uploadUrl?: string; completeUrl?: string; error?: { message?: string } }
          | null;
        if (!response.ok || !data?.transfer || !data.uploadUrl || !data.completeUrl) {
          throw new Error(data?.error?.message ?? "Couldn't start the transfer.");
        }
        session = { id: data.transfer.id, token: data.transfer.token, uploadUrl: data.uploadUrl, completeUrl: data.completeUrl };
        sessionRef.current = session;
      } else {
        // Resuming: ask the server what it already has.
        const progress = await fetchProgress(session);
        if (progress) {
          snapshot.forEach((item, index) => {
            const received = clamp(progress.received?.[index] ?? 0, 0, item.file.size);
            sentStart[index] = received;
            patchItem(item.id, { sent: received });
          });
        }
      }

      let smoothedSpeed = 0;
      for (let index = 0; index < snapshot.length; index += 1) {
        const item = snapshot[index];
        if (cancelRef.current) throw new CancelledError("Upload cancelled.");
        if (sentStart[index] >= item.file.size) {
          patchItem(item.id, { status: "done", sent: item.file.size });
          continue;
        }
        patchItem(item.id, { status: "uploading" });
        await uploadFileInChunks(session, index, item.file, sentStart[index], {
          cancelled: () => cancelRef.current,
          register: (xhr) => {
            xhrRef.current = xhr;
          },
          onProgress: (sent) => patchItem(item.id, { sent }),
          onSpeed: (bytesPerSecond) => {
            smoothedSpeed = smoothedSpeed > 0 ? smoothedSpeed * 0.5 + bytesPerSecond * 0.5 : bytesPerSecond;
            setSpeed(smoothedSpeed);
          },
        });
        patchItem(item.id, { status: "done", sent: item.file.size });
      }

      const final = await fetch(session.completeUrl, { method: "POST", headers: { "x-transfer-token": session.token } });
      const finalData = (await final.json().catch(() => null)) as { error?: { message?: string }; transfer?: { expiresAt?: string } } | null;
      if (!final.ok) {
        throw new Error(finalData?.error?.message ?? "Couldn't finalise the transfer.");
      }

      addHistoryEntry({
        id: session.id,
        direction: "sent",
        kind: "link",
        title: snapshot[0]?.file.name ?? "Files",
        detail: `${snapshot.length} ${plural(snapshot.length, "file")} · ${formatBytes(totalSize)}`,
        code: null,
        url: `${window.location.origin}/t/${session.token}`,
        token: session.token,
        createdAt: Date.now(),
        expiresAt: typeof finalData?.transfer?.expiresAt === "string" ? Date.parse(finalData.transfer.expiresAt) : null,
        downloadedAt: null,
      });
      toast.success("Link created");
      router.push(`/sent/${session.id}?token=${encodeURIComponent(session.token)}`);
      return;
    } catch (err) {
      if (err instanceof CancelledError) {
        discardSession();
        setItems((list) => list.map((item) => ({ ...item, status: "queued" as const, sent: 0 })));
        setPaused(false);
      } else {
        const saved = Boolean(sessionRef.current);
        const reason = err instanceof Error ? err.message : "Something went wrong.";
        toast.error(saved ? "Upload paused" : "Couldn't create the link", saved ? `${reason} Your progress is saved.` : reason);
        setItems((list) => list.map((item) => (item.status === "uploading" ? { ...item, status: "error" as const } : item)));
        setPaused(saved);
      }
      setSpeed(0);
      setPhase("idle");
    }
  };

  // ── "Send Link / Message": a typed message with its own 6-digit code ────────────
  // The file picker below is simply not rendered; none of its state is touched.
  if (tab === "text") {
    return (
      <div className="flex flex-col gap-4">
        <SendTabs tab="text" onChange={setTab} />
        <TextSend />
      </div>
    );
  }

  // ── Code mode: files chosen → a real PeerJS room id appears immediately ──────────
  if (mode === "key" && items.length > 0) {
    return (
      <div className="flex flex-col gap-4">
        <SendTabs tab="file" onChange={setTab} />
        <CodeSend
          files={items.map((item) => item.file)}
          onEdit={() => {
            setItems([]);
            window.setTimeout(() => inputRef.current?.click(), 50);
          }}
          onUseLink={() => setMode("link")}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <SendTabs tab="file" disabled={busy} onChange={setTab} />
      <div
        role="button"
        tabIndex={0}
        aria-label="Add files. Drag and drop here, or press Enter to browse."
        aria-disabled={busy}
        onClick={() => {
          if (!busy) inputRef.current?.click();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (!busy) inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`group flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-signal-200 sm:gap-3 sm:py-8 ${
          dragOver ? "border-signal-500 bg-signal-50" : "border-ink-200 bg-paper-2/60 hover:border-signal-400 hover:bg-signal-50/50"
        }`}
      >
        <input ref={inputRef} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onInput} />
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-signal-600 text-white shadow-[0_10px_24px_-10px_rgba(36,84,230,0.8)] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105">
          <Icon name="upload" className="h-6 w-6" strokeWidth={2.2} />
        </span>
        <span className="block">
          <span className="block text-[15px] font-semibold text-ink-950">Drag & drop files here</span>
          <span className="mt-0.5 block text-sm text-ink-500">
            or <span className="font-semibold text-signal-600 underline decoration-signal-200 underline-offset-4">browse</span> · up to{" "}
            {MAX_TRANSFER_GB} GB · any file type
          </span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-ink-50 p-1.5" role="tablist" aria-label="How to send">
        {[
          { value: "key" as Mode, meta: CODE_MODE, icon: "key" as const },
          { value: "link" as Mode, meta: LINK_MODE, icon: "link" as const },
        ].map(({ value, meta, icon }) => {
          const active = mode === value;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={busy}
              onClick={() => chooseMode(value)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all duration-200 disabled:opacity-70 sm:gap-3 sm:px-4 ${
                active ? "bg-white shadow-card ring-1 ring-ink-100" : "text-ink-500 hover:text-ink-800"
              }`}
            >
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors ${active ? "bg-coral-500 text-white" : "bg-ink-100 text-ink-500"}`}>
                <Icon name={icon} className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0">
                <span className={`block text-sm font-bold ${active ? "text-ink-950" : ""}`}>{meta.label}</span>
                <span className="block truncate text-[11px] text-ink-500">{meta.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {mode === "link" && (
        <div className="animate-fade-up grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="expiry" className="label">
              Link valid for
            </label>
            <select
              id="expiry"
              className="input"
              value={expiry}
              disabled={busy}
              onChange={(event) => {
                resetSession();
                setExpiry(event.target.value);
              }}
            >
              {EXPIRY_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="downloads" className="label">
              Download limit
            </label>
            <select
              id="downloads"
              className="input"
              value={downloads}
              disabled={busy}
              onChange={(event) => {
                resetSession();
                setDownloads(event.target.value);
              }}
            >
              {DOWNLOAD_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            {showMessage ? (
              <textarea
                className="input min-h-[72px] resize-y"
                placeholder="Add a short note for the receiver (optional)"
                value={message}
                maxLength={MAX_MESSAGE_LENGTH}
                disabled={busy}
                onChange={(event) => setMessage(event.target.value)}
              />
            ) : (
              <button
                type="button"
                className="flex items-center gap-1.5 text-sm font-medium text-signal-600 hover:text-signal-700"
                onClick={() => setShowMessage(true)}
              >
                <Icon name="message" className="h-4 w-4" /> Add a message for the receiver
              </button>
            )}
          </div>
        </div>
      )}

      {items.length > 0 && (
        <ul className="max-h-56 space-y-2 overflow-y-auto pr-1" aria-label="Files to send">
          {items.map((item) => {
            const percent = item.file.size > 0 ? Math.round((item.sent / item.file.size) * 100) : item.status === "done" ? 100 : 0;
            return (
              <li key={item.id} className="flex animate-pop items-center gap-3 rounded-xl border border-ink-100 bg-white px-3 py-2">
                <FileIcon mimeType={item.file.type} name={item.file.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink-900">{item.file.name}</p>
                  {item.status === "uploading" && (
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
                      <div
                        className="shimmer h-full rounded-full transition-[width] duration-200"
                        style={{ width: `${Math.max(3, percent)}%`, backgroundColor: "var(--color-signal-500)" }}
                      />
                    </div>
                  )}
                  <div className="mt-1 flex items-center gap-2 text-xs text-ink-500">
                    <span className="tabular">{formatBytes(item.file.size)}</span>
                    {item.status === "uploading" && <span className="tabular font-semibold text-signal-600">{percent}%</span>}
                    {item.status === "error" && <span className="font-semibold text-amber-500">Paused</span>}
                    {item.status === "done" && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-mint-600">
                        <Icon name="check" className="h-3.5 w-3.5" strokeWidth={3} /> Uploaded
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  disabled={busy}
                  className="rounded-lg p-1.5 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-800 disabled:opacity-40"
                  aria-label={`Remove ${item.file.name}`}
                >
                  <Icon name="x" className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-3 border-t border-ink-100 pt-4">
        <div className="flex items-center justify-between gap-3">
          <div className="tabular text-sm text-ink-500">
            {items.length
              ? `${items.length} ${plural(items.length, "file")} · ${formatBytes(totalSize)}`
              : mode === "key"
                ? "Pick files and a 6-digit code appears instantly"
                : `Free · no sign-up · ${LIMITS.maxFiles.toLocaleString()} files max`}
          </div>
          {busy && speed > 0 && <div className="tabular text-xs font-semibold text-signal-600">{formatBytes(speed)}/s</div>}
        </div>
        {busy && (
          <div className="h-2 w-full overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={overall} aria-label="Upload progress">
            <div className="shimmer h-full rounded-full transition-[width] duration-300" style={{ width: `${Math.max(2, overall)}%`, backgroundColor: "var(--color-signal-500)" }} />
          </div>
        )}
        {mode === "key" ? (
          <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => inputRef.current?.click()}>
            <Icon name="plus" /> Choose files
          </button>
        ) : (
          <div className="flex gap-2">
            {busy && (
              <button type="button" className="btn btn-outline btn-lg" onClick={cancel}>
                Cancel
              </button>
            )}
            <button type="button" onClick={start} disabled={busy} className="btn btn-primary btn-lg flex-1">
              <Icon name={busy ? "upload" : needsResume ? "refresh" : "link"} />
              {busy ? `Uploading ${overall}%` : needsResume ? "Resume upload" : "Create link"}
            </button>
          </div>
        )}
        {needsResume && (
          <p className="text-center text-xs leading-relaxed text-ink-500">
            Link uploads pass through our server, which this network seems to block.{" "}
            <button
              type="button"
              className="font-semibold text-signal-600 hover:underline"
              onClick={() => {
                discardSession();
                setItems((list) => list.map((item) => ({ ...item, status: "queued" as const, sent: 0 })));
                setPaused(false);
                setMode("key");
              }}
            >
              Send with a code instead
            </button>{" "}
            — that goes directly from device to device.
          </p>
        )}
        {mode === "key" && items.length === 0 && (
          <p className="text-center text-xs text-ink-400">Files go straight from this device to the other one. Keep this tab open until it's downloaded.</p>
        )}
      </div>
    </div>
  );
}
