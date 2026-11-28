"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { useNow } from "@/components/ui/Countdown";
import { StoredFileList, TextResult, type CodeLookupTransfer } from "@/components/transfer/TextReceive";
import { FileIcon } from "@/components/ui/FileIcon";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/Toast";
import { formatBytes, plural } from "@/lib/format";
import { receiveFiles, type FileMeta, type ReceivedFile, type TransferMeta } from "@/lib/p2pEngine";
import { errorMessage, joinWithCode, supportsDirectTransfer, type CodeSession } from "@/lib/p2pPeer";
import { normalizeKey } from "@/lib/validation";
import { addHistoryEntry, markHistoryDownloaded } from "@/lib/history";

/** Shape of a transfer as the server describes link transfers (used by the link page). */
export interface ReceivedTransfer {
  id: string;
  type: "key" | "link";
  key: string | null;
  status: string;
  statusReason?: string | null;
  message: string | null;
  expiresAt: string;
  downloadCount: number;
  maxDownloads: number | null;
  totalSize: number;
  fileCount: number;
  serverNow?: string;
  files: { id: string; name: string; size: number; mimeType: string }[];
}

export function KeyInput({
  digits,
  refs,
  error,
  onChange,
  onKeyDown,
}: {
  digits: string[];
  refs: React.MutableRefObject<(HTMLInputElement | null)[]>;
  error?: string | null;
  onChange: (index: number, event: ChangeEvent<HTMLInputElement>) => void;
  onKeyDown: (index: number, event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="flex justify-between gap-1.5 sm:gap-3">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            refs.current[index] = element;
          }}
          value={digit}
          onChange={(event) => onChange(index, event)}
          onKeyDown={(event) => onKeyDown(index, event)}
          onFocus={(event) => event.target.select()}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          aria-label={`Digit ${index + 1}`}
          maxLength={6}
          className={`tabular h-16 w-full min-w-0 rounded-tile border-2 bg-white text-center text-2xl font-bold text-ink-950 outline-none transition-all duration-150 focus:ring-4 sm:h-[72px] sm:text-3xl ${
            error
              ? "border-rose-500 focus:border-rose-500 focus:ring-rose-100"
              : digit
                ? "border-coral-500 focus:border-coral-500 focus:ring-coral-100"
                : "border-ink-200 hover:border-ink-300 focus:border-coral-500 focus:ring-coral-100"
          }`}
        />
      ))}
    </div>
  );
}

type Status = "idle" | "lookup" | "text" | "stored" | "connecting" | "receiving" | "done" | "error";

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function autoSave(list: ReceivedFile[]): Promise<void> {
  // Browsers may block rapid automatic downloads, so space them out; the Save buttons cover the rest.
  for (let index = 0; index < list.length; index += 1) {
    saveBlob(list[index].blob, list[index].name);
    if (index < list.length - 1) await new Promise((resolve) => window.setTimeout(resolve, 1500));
  }
}

/**
 * The receiver's half: type the 6-digit code, connect straight to the sender's
 * device, watch the real progress, and save the files when they arrive.
 */
export function ReceiveWidget({ initialKey = "" }: { initialKey?: string }) {
  const toast = useToast();
  const now = useNow(1000);
  const [digits, setDigits] = useState<string[]>(() => {
    const clean = normalizeKey(initialKey).slice(0, 6);
    return Array.from({ length: 6 }, (_, i) => clean[i] ?? "");
  });
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<TransferMeta | null>(null);
  const [progress, setProgress] = useState({ received: 0, total: 0, fileIndex: 0, fileReceived: 0 });
  const [files, setFiles] = useState<ReceivedFile[]>([]);
  const [speed, setSpeed] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [message, setMessage] = useState("");
  const [messageExpiry, setMessageExpiry] = useState("");
  const [messageClock, setMessageClock] = useState<string | null>(null);
  const [stored, setStored] = useState<CodeLookupTransfer | null>(null);

  const runRef = useRef(0);
  const sessionRef = useRef<CodeSession | null>(null);
  const receiverRef = useRef<{ dispose(): void } | null>(null);
  const meterRef = useRef({ time: 0, bytes: 0, value: 0 });
  const autoStarted = useRef(false);
  const key = digits.join("");

  /** Aborts whatever is running and makes any late callbacks ignore themselves. */
  const stop = useCallback(() => {
    runRef.current += 1;
    receiverRef.current?.dispose();
    receiverRef.current = null;
    sessionRef.current?.close();
    sessionRef.current = null;
    setSpeed(0);
  }, []);

  useEffect(() => () => stop(), [stop]);

  const start = async (value: string) => {
    stop();
    const run = runRef.current;
    setError(null);
    setFiles([]);
    setMeta(null);
    setMessage("");
    setStored(null);
    setProgress({ received: 0, total: 0, fileIndex: 0, fileReceived: 0 });

    // A code can now also carry a stored message or link, so ask the server first.
    // It answers 404 for file codes sent device-to-device, which then take the
    // direct route below, exactly as before.
    setStatus("lookup");
    try {
      const response = await fetch(`/api/receive?key=${value}`, { cache: "no-store" });
      const data = (await response.json().catch(() => null)) as { transfer?: CodeLookupTransfer; error?: { message?: string } } | null;
      if (run !== runRef.current) return;
      if (response.ok && data?.transfer) {
        if (data.transfer.payloadType === "text") {
          setMessage(data.transfer.content ?? "");
          setMessageExpiry(data.transfer.expiresAt);
          setMessageClock(data.transfer.serverNow);
          addHistoryEntry({
            id: `received:${data.transfer.id}`,
            direction: "received",
            kind: "message",
            title: "Message",
            detail: (data.transfer.content ?? "").slice(0, 60),
            code: value,
            url: null,
            token: null,
            createdAt: Date.now(),
            expiresAt: Date.parse(data.transfer.expiresAt),
            downloadedAt: Date.now(),
          });
          setStatus("text");
          return;
        }
        setStored(data.transfer);
        addHistoryEntry({
          id: `received:${data.transfer.id}`,
          direction: "received",
          kind: "file",
          title: data.transfer.files[0]?.name ?? "Files",
          detail: `${data.transfer.files.length} ${plural(data.transfer.files.length, "file")} · ${formatBytes(data.transfer.totalSize)}`,
          code: value,
          url: null,
          token: null,
          createdAt: Date.now(),
          expiresAt: Date.parse(data.transfer.expiresAt),
          downloadedAt: null,
        });
        setStatus("stored");
        return;
      }
      if (response.status !== 404) {
        setStatus("error");
        setError(data?.error?.message ?? "Something went wrong while checking the code.");
        return;
      }
    } catch {
      if (run !== runRef.current) return;
      // The server didn't answer; the direct device-to-device route may still work.
    }

    if (!supportsDirectTransfer()) {
      setStatus("error");
      setError("This browser can't make direct device-to-device connections. Try current Chrome, Safari, Firefox or Edge.");
      return;
    }
    setStatus("connecting");
    setStartedAt(Date.now());
    meterRef.current = { time: Date.now(), bytes: 0, value: 0 };
    try {
      const session = await joinWithCode(value);
      if (run !== runRef.current) {
        session.close();
        return;
      }
      sessionRef.current = session;
      receiverRef.current = receiveFiles(session.transport, {
        onMeta: (info) => {
          if (run !== runRef.current) return;
          setMeta(info);
          setProgress({ received: 0, total: info.total, fileIndex: 0, fileReceived: 0 });
          setStatus("receiving");
        },
        onProgress: (received, total, fileIndex, fileReceived) => {
          if (run !== runRef.current) return;
          const meter = meterRef.current;
          const timestamp = Date.now();
          const elapsed = (timestamp - meter.time) / 1000;
          if (elapsed >= 0.5) {
            const rate = (received - meter.bytes) / elapsed;
            meter.value = meter.value > 0 ? meter.value * 0.6 + rate * 0.4 : rate;
            meter.time = timestamp;
            meter.bytes = received;
            setSpeed(meter.value);
          }
          setProgress({ received, total, fileIndex, fileReceived });
        },
        onFile: (file) => {
          if (run === runRef.current) setFiles((list) => [...list, file]);
        },
        onComplete: (list) => {
          if (run !== runRef.current) return;
          addHistoryEntry({
            id: `received:code:${value}`,
            direction: "received",
            kind: "file",
            title: list[0]?.name ?? "Files",
            detail: `${list.length} ${plural(list.length, "file")} · ${formatBytes(list.reduce((sum, file) => sum + file.size, 0))}`,
            code: value,
            url: null,
            token: null,
            createdAt: Date.now(),
            expiresAt: null,
            downloadedAt: Date.now(),
          });
          setStatus("done");
          setSpeed(0);
          void autoSave(list);
        },
        onError: (problem) => {
          if (run !== runRef.current) return;
          setStatus("error");
          setError(problem.message);
          setSpeed(0);
        },
      });
    } catch (problem) {
      if (run !== runRef.current) return;
      setStatus("error");
      setError(errorMessage(problem));
    }
  };

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (key.length !== 6) {
      toast.info("Enter all 6 digits", "A code is exactly 6 numbers.");
      refs.current[key.length]?.focus();
      return;
    }
    void start(key);
  };

  // Arrived via QR code or a shared link: the code is already known, connect right away.
  useEffect(() => {
    const wanted = normalizeKey(initialKey);
    if (autoStarted.current || wanted.length !== 6) return;
    autoStarted.current = true;
    void start(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChange = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const raw = normalizeKey(event.target.value);
    setError(null);
    if (!raw) {
      setDigits((list) => list.map((value, i) => (i === index ? "" : value)));
      return;
    }
    if (raw.length > 1) {
      // Pasted a whole code: spread it across the boxes.
      const next = [...digits];
      let cursor = index;
      for (const char of raw.slice(0, 6 - index)) {
        next[cursor] = char;
        cursor += 1;
      }
      setDigits(next);
      refs.current[Math.min(cursor, 5)]?.focus();
      return;
    }
    setDigits((list) => list.map((value, i) => (i === index ? raw : value)));
    if (index < 5) refs.current[index + 1]?.focus();
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      event.preventDefault();
      setDigits((list) => list.map((value, i) => (i === index - 1 ? "" : value)));
      refs.current[index - 1]?.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      refs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      refs.current[index + 1]?.focus();
    }
  };

  const reset = () => {
    stop();
    setStatus("idle");
    setError(null);
    setDigits(Array.from({ length: 6 }, () => ""));
    requestAnimationFrame(() => refs.current[0]?.focus());
  };

  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const percent = progress.total > 0 ? Math.min(100, Math.floor((progress.received / progress.total) * 100)) : status === "done" ? 100 : 0;
  const currentName = meta?.files[progress.fileIndex]?.name;

  if (status === "lookup") {
    return (
      <div className="flex flex-col items-center gap-4 py-8 text-center" role="status">
        <span className="h-10 w-10 animate-spin rounded-full border-[3px] border-coral-100 border-t-coral-500" />
        <p className="text-sm font-semibold text-ink-800">Checking code…</p>
      </div>
    );
  }

  if (status === "text") {
    return <TextResult text={message} expiresAt={messageExpiry} anchor={messageClock} onReset={reset} />;
  }

  if (status === "stored" && stored) {
    return (
      <StoredFileList
        transfer={stored}
        onReset={reset}
        onDownload={() => markHistoryDownloaded(`received:${stored.id}`)}
      />
    );
  }

  if (status === "connecting") {
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center" role="status">
        <span className="h-10 w-10 animate-spin rounded-full border-[3px] border-coral-100 border-t-coral-500" />
        <div>
          <p className="text-base font-semibold text-ink-950">Connecting to the sender…</p>
          <p className="mt-1 text-sm text-ink-500">
            {elapsed >= 8
              ? "Still trying. Some networks need a moment for a direct connection."
              : "The sender's tab needs to stay open."}
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={reset}>
          Cancel
        </button>
      </div>
    );
  }

  if (status === "receiving" && meta) {
    return (
      <div className="flex flex-col gap-4" aria-live="polite">
        <div>
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold text-ink-950">Receiving {meta.files.length} {plural(meta.files.length, "file")}</p>
            <span className="tabular text-sm font-bold text-signal-600">{percent}%</span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-ink-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="h-full rounded-full bg-signal-500 transition-[width] duration-200" style={{ width: `${percent}%` }} />
          </div>
          <p className="tabular mt-1.5 text-xs text-ink-500">
            {formatBytes(progress.received)} of {formatBytes(progress.total)}
            {speed > 0 ? ` · ${formatBytes(speed)}/s` : ""}
            {currentName ? ` · ${currentName}` : ""}
          </p>
        </div>
        <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white">
          {meta.files.map((file: FileMeta, index: number) => {
            const done = index < progress.fileIndex;
            const current = index === progress.fileIndex;
            const ratio = file.size > 0 ? (current ? progress.fileReceived / file.size : done ? 1 : 0) : current ? 1 : 0;
            return (
              <li key={file.id + index} className="flex items-center gap-3 px-3.5 py-2.5">
                <FileIcon mimeType={file.type} name={file.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink-900">{file.name}</p>
                  {current ? (
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
                      <div className="h-full rounded-full bg-signal-500" style={{ width: `${Math.round(ratio * 100)}%` }} />
                    </div>
                  ) : (
                    <p className="tabular text-xs text-ink-500">{formatBytes(file.size)}</p>
                  )}
                </div>
                {done && <Icon name="check" className="h-4 w-4 text-mint-600" strokeWidth={3} />}
              </li>
            );
          })}
        </ul>
        <p className="text-center text-xs text-ink-400">Keep this tab open until the transfer finishes.</p>
      </div>
    );
  }

  if (status === "done" && meta) {
    const list = files.length ? files : meta.files.map((file) => ({ ...file, blob: new Blob([], { type: file.type }) }));
    return (
      <div className="animate-pop flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-mint-100 text-mint-600">
            <Icon name="check" className="h-5 w-5" strokeWidth={3} />
          </span>
          <div>
            <p className="font-semibold text-ink-950">{meta.files.length} {plural(meta.files.length, "file")} received</p>
            <p className="tabular text-sm text-ink-500">{formatBytes(meta.total)} in total</p>
          </div>
        </div>

        {meta.message && <p className="rounded-xl bg-ink-50 px-3.5 py-2.5 text-sm italic text-ink-700">“{meta.message}”</p>}

        <ul className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-white">
          {list.map((file, index) => (
            <li key={file.id + index} className="flex items-center gap-3 px-3.5 py-2.5">
              <FileIcon mimeType={file.type} name={file.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink-900">{file.name}</p>
                <p className="tabular text-xs text-ink-500">{formatBytes(file.size)}</p>
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => saveBlob(file.blob, file.name)}>
                Save
              </button>
            </li>
          ))}
        </ul>

        <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => void autoSave(list)}>
          <Icon name="download" className="h-5 w-5" />
          {list.length > 1 ? "Save all files" : "Save file"}
        </button>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs leading-relaxed text-ink-400">The download starts by itself. If nothing shows up, tap Save.</p>
          <button type="button" className="shrink-0 text-sm font-medium text-ink-500 hover:text-ink-900" onClick={reset}>
            Enter another code
          </button>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="animate-pop flex flex-col gap-4">
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-100/60 px-3.5 py-3 text-sm font-medium text-rose-500">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error ?? "Something went wrong."}</span>
        </p>
        <ul className="grid gap-1.5 text-xs leading-relaxed text-ink-500">
          <li className="flex gap-2">
            <Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal-600" />
            The code must be typed within 10 minutes of it being created.
          </li>
          <li className="flex gap-2">
            <Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal-600" />
            The sender's tab must still be open on their device.
          </li>
          <li className="flex gap-2">
            <Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal-600" />
            Both devices need internet. Strict corporate firewalls can block direct connections.
          </li>
        </ul>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn btn-primary flex-1"
            onClick={() => {
              if (key.length === 6) void start(key);
              else reset();
            }}
          >
            <Icon name="refresh" /> {key.length === 6 ? "Try again" : "Back"}
          </button>
          <button type="button" className="btn btn-outline" onClick={reset}>
            New code
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" autoComplete="off">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-coral-500 text-white shadow-key">
          <Icon name="key" className="h-5 w-5" strokeWidth={2.2} />
        </span>
        <div>
          <p className="font-semibold text-ink-950">Enter the 6-digit code</p>
          <p className="text-sm text-ink-500">Ask the sender for their code. It works for 10 minutes.</p>
        </div>
      </div>

      <KeyInput digits={digits} refs={refs} onChange={onChange} onKeyDown={onKeyDown} />

      <button type="submit" className="btn btn-coral btn-lg w-full">
        <Icon name="download" /> Receive files
      </button>

      <p className="text-center text-xs leading-relaxed text-ink-400">On a phone you can also scan the QR code on the sender's screen. The file comes straight from their device.</p>
    </form>
  );
}
