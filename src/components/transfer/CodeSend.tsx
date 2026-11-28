"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/ui/CopyButton";
import { useHost, useNow, useOrigin } from "@/components/ui/Countdown";
import { FileIcon } from "@/components/ui/FileIcon";
import { Icon } from "@/components/ui/Icon";
import { QrCode } from "@/components/ui/QrCode";
import { useToast } from "@/components/ui/Toast";
import { KEY_TTL_SECONDS, formatCode } from "@/lib/config";
import { addHistoryEntry, expireHistoryEntry, markHistoryDownloaded } from "@/lib/history";
import { formatBytes, plural, timeLeft } from "@/lib/format";
import { P2P_PROTOCOL, TransferError, sendFiles, type OutgoingFile, type Transport } from "@/lib/p2pEngine";
import { describePeerError, isPeerErrorType, openCodeHost, randomCode, supportsDirectTransfer, type CodeHost } from "@/lib/p2pPeer";

type Setup = "preparing" | "ready" | "error";
interface ActiveTransfer {
  status: "connecting" | "sending";
  sent: number;
  delivered: number;
}

/**
 * The sender's half of a direct transfer. Picking files creates a real PeerJS
 * room id straight away; when another device enters it, the files stream over
 * a data channel. This component must stay mounted for the code to work.
 */
export function CodeSend({ files, onEdit, onUseLink }: { files: File[]; onEdit: () => void; onUseLink: () => void }) {
  const toast = useToast();
  const origin = useOrigin();
  const site = useHost();
  const now = useNow(1000);

  const [setup, setSetup] = useState<Setup>("preparing");
  const [code, setCode] = useState("");
  const [expiresAt, setExpiresAt] = useState(0);
  const [setupError, setSetupError] = useState("");
  const [problem, setProblem] = useState("");
  const [signalLost, setSignalLost] = useState(false);
  const [active, setActive] = useState<ActiveTransfer | null>(null);
  const [deliveries, setDeliveries] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [speed, setSpeed] = useState(0);

  const hostRef = useRef<CodeHost | null>(null);
  /** The live code, readable from callbacks that were created on earlier renders. */
  const codeRef = useRef("");
  const activeRef = useRef<Transport | null>(null);
  const stoppedRef = useRef(false);
  const meterRef = useRef({ time: 0, bytes: 0, value: 0 });
  const filesRef = useRef(files);
  filesRef.current = files;

  const total = files.reduce((sum, file) => sum + file.size, 0);
  const left = expiresAt ? timeLeft(expiresAt, now) : null;
  const expired = Boolean(left?.expired);
  // The list is the effect's identity: same files, same code.
  const filesKey = files.map((file) => `${file.name}:${file.size}:${file.lastModified}`).join("|");

  useEffect(() => {
    if (!supportsDirectTransfer()) {
      setSetupError("This browser can't make direct device-to-device connections. Try current Chrome, Safari, Firefox or Edge.");
      setSetup("error");
      return;
    }
    let disposed = false;
    let entryId: string | null = null;
    setSetup("preparing");
    setProblem("");
    setSignalLost(false);
    setDeliveries(0);
    setActive(null);

    (async () => {
      // The signalling server rejects ids that are taken; simply draw another code.
      for (let tries = 0; tries < 4; tries += 1) {
        const candidate = randomCode();
        try {
          const handle = await openCodeHost(candidate, {
            onReceiver: (transport) => {
              if (!disposed) accept(transport);
            },
            onSignal: (online) => {
              if (!disposed) setSignalLost(!online);
            },
            onProblem: (message) => {
              if (!disposed) setProblem(message);
            },
          });
          if (disposed) {
            handle.close();
            return;
          }
          hostRef.current = handle;
          codeRef.current = candidate;
          entryId = `code:${candidate}`;
          addHistoryEntry({
            id: entryId,
            direction: "sent",
            kind: "file",
            title: files[0]?.name ?? "Files",
            detail: `${files.length} ${plural(files.length, "file")} · ${formatBytes(total)}`,
            code: candidate,
            url: null,
            token: null,
            createdAt: Date.now(),
            expiresAt: Date.now() + KEY_TTL_SECONDS * 1000,
            downloadedAt: null,
          });
          setCode(candidate);
          setExpiresAt(Date.now() + KEY_TTL_SECONDS * 1000);
          setSetup("ready");
          return;
        } catch (error) {
          if (disposed) return;
          if (isPeerErrorType(error, "unavailable-id")) continue;
          setSetupError(describePeerError(error));
          setSetup("error");
          return;
        }
      }
      if (!disposed) {
        setSetupError("Couldn't create a code just now. Please try again.");
        setSetup("error");
      }
    })();

    return () => {
      disposed = true;
      // The code only works while this screen is open, so from here on it counts as expired.
      if (entryId) expireHistoryEntry(entryId);
      stoppedRef.current = true;
      activeRef.current?.close();
      activeRef.current = null;
      hostRef.current?.close();
      hostRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filesKey, attempt]);

  // A code accepts devices for ten minutes; a transfer already running is left to finish.
  useEffect(() => {
    if (expired && hostRef.current) {
      hostRef.current.close();
      hostRef.current = null;
    }
  }, [expired]);

  const meter = (sent: number) => {
    const state = meterRef.current;
    const timestamp = Date.now();
    const elapsed = (timestamp - state.time) / 1000;
    if (elapsed >= 0.5) {
      const rate = (sent - state.bytes) / elapsed;
      state.value = state.value > 0 ? state.value * 0.6 + rate * 0.4 : rate;
      state.time = timestamp;
      state.bytes = sent;
      setSpeed(state.value);
    }
  };

  const accept = (transport: Transport) => {
    const current = activeRef.current;
    if (current) {
      // One receiver at a time; the code stays valid for the next one afterwards.
      try {
        current.send(JSON.stringify({ v: P2P_PROTOCOL, type: "error", message: "The sender is busy with another device. Try again in a moment." }));
        window.setTimeout(() => current.close(), 400);
      } catch {
        // Already closed.
      }
      return;
    }
    activeRef.current = transport;
    stoppedRef.current = false;
    meterRef.current = { time: Date.now(), bytes: 0, value: 0 };
    setSpeed(0);
    setProblem("");
    setActive({ status: "connecting", sent: 0, delivered: 0 });
    void run(transport);
  };

  const run = async (transport: Transport) => {
    const outgoing: OutgoingFile[] = filesRef.current.map((file, index) => ({
      id: `${index}-${file.name}`,
      name: file.name,
      size: file.size,
      type: file.type || "application/octet-stream",
      slice: (start, end) => file.slice(start, end),
    }));
    try {
      await sendFiles(transport, outgoing, null, {
        onReady: () => setActive({ status: "sending", sent: 0, delivered: 0 }),
        onProgress: (sent, delivered) => {
          meter(sent);
          setActive({ status: "sending", sent, delivered });
        },
      });
      if (activeRef.current === transport) activeRef.current = null;
      setActive(null);
      setSpeed(0);
      transport.close();
      setDeliveries((count) => count + 1);
      if (codeRef.current) markHistoryDownloaded(`code:${codeRef.current}`);
      toast.success("Delivered", "The other device received every file.");
    } catch (error) {
      if (activeRef.current === transport) activeRef.current = null;
      setActive(null);
      setSpeed(0);
      if (!stoppedRef.current) setProblem(error instanceof TransferError ? error.message : "The transfer didn't finish.");
    }
  };

  const stop = () => {
    stoppedRef.current = true;
    activeRef.current?.close();
  };

  const share = async () => {
    const text = `I sent you ${files.length} ${plural(files.length, "file")}. Open ${site}, tap Receive and enter the code ${formatCode(code)}.`;
    const url = `${origin}/receive?key=${code}`;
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

  const percent = (bytes: number) => (total > 0 ? Math.min(100, Math.round((bytes / total) * 100)) : active ? 100 : 0);

  if (setup === "preparing") {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center" role="status">
        <span className="h-9 w-9 animate-spin rounded-full border-[3px] border-coral-100 border-t-coral-500" />
        <p className="text-sm font-semibold text-ink-800">Creating your code…</p>
        <p className="text-xs text-ink-500">Contacting the connection service</p>
      </div>
    );
  }

  if (setup === "error") {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-rose-100 text-rose-500">
          <Icon name="alert" className="h-6 w-6" />
        </span>
        <p className="text-base font-semibold text-ink-950">Couldn't create a code</p>
        <p className="max-w-sm text-sm leading-relaxed text-ink-600">{setupError}</p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          <button type="button" className="btn btn-primary" onClick={() => setAttempt((value) => value + 1)}>
            <Icon name="refresh" /> Try again
          </button>
          <button type="button" className="btn btn-outline" onClick={onEdit}>
            Choose other files
          </button>
        </div>
        <button type="button" className="mt-1 text-sm font-medium text-signal-600 hover:underline" onClick={onUseLink}>
          Send with a link instead
        </button>
      </div>
    );
  }

  const live = !expired;
  const busy = active !== null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
        <div className={live ? "" : "opacity-50"}>
          <p className="label text-center sm:text-left">6-digit code</p>
          <div className="flex gap-1 sm:gap-2" role="img" aria-label={`Code ${code.split("").join(", ")}`}>
            {code.split("").map((digit, index) => (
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
        </div>
        {live && (
          <div className="flex flex-col items-center gap-2">
            <QrCode value={`${origin || "https://beam.app"}/receive?key=${code}`} size={120} label="QR code: scan on the other device to receive these files" />
            <p className="text-xs font-medium text-ink-500">Scan on the other device</p>
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-ink-50 p-4" aria-live="polite">
        {expired && !busy ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-600">
              <Icon name="clock" className="h-4 w-4" /> This code expired
            </p>
            <p className="max-w-xs text-xs leading-relaxed text-ink-600">Codes accept devices for 10 minutes. Get a new code to send these files again.</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAttempt((value) => value + 1)}>
              <Icon name="refresh" /> New code
            </button>
          </div>
        ) : busy ? (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold text-ink-950">{active.status === "sending" ? "Sending to the other device" : "Connected, starting…"}</span>
              <span className="tabular font-semibold text-signal-600">{percent(active?.sent ?? 0)}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-ink-200" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent(active?.sent ?? 0)}>
              <div className="h-full rounded-full bg-signal-500 transition-[width] duration-200" style={{ width: `${percent(active?.sent ?? 0)}%` }} />
            </div>
            <div className="tabular flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-ink-600">
              <span>
                {formatBytes(active?.sent ?? 0)} of {formatBytes(total)}
                {speed > 0 && active?.status === "sending" ? ` · ${formatBytes(speed)}/s` : ""}
              </span>
              <span className="text-mint-600">Received there: {percent(active?.delivered ?? 0)}%</span>
            </div>
            <button type="button" className="btn btn-outline btn-sm self-start" onClick={stop}>
              Stop sending
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-center">
            {deliveries > 0 ? (
              <p className="inline-flex animate-pop items-center gap-1.5 text-sm font-semibold text-mint-600">
                <Icon name="check" className="h-4 w-4" strokeWidth={3} />
                Delivered {deliveries} {plural(deliveries, "time")}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-800">
                <span className="h-2 w-2 animate-pulse rounded-full bg-coral-500" />
                Waiting for the other device…
              </p>
            )}
            <p className="text-xs text-ink-500">Keep this tab open. This page updates by itself when the file is downloaded.</p>
          </div>
        )}
      </div>

      {!busy && live && (
        <ol className="grid gap-2 text-sm text-ink-700 sm:grid-cols-3 sm:gap-3">
          {[
            <>Open <strong className="text-ink-950">{site || "this website"}</strong> on the other device</>,
            <>Tap <strong className="text-ink-950">Receive</strong></>,
            <>Type <strong className="tabular text-ink-950">{formatCode(code)}</strong></>,
          ].map((step, index) => (
            <li key={index} className="flex items-start gap-2.5 rounded-2xl border border-ink-100 bg-white p-3">
              <span className="display grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink-950 text-[11px] font-bold text-white">{index + 1}</span>
              <span className="leading-snug">{step}</span>
            </li>
          ))}
        </ol>
      )}

      {(signalLost || problem) && (
        <p className="flex items-start gap-2 rounded-xl bg-amber-100/60 px-3.5 py-2.5 text-sm font-medium text-amber-600" role="alert">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {problem || "Reconnecting to the connection service…"}
            {problem && deliveries === 0 ? " The code still works: ask the other device to enter it again." : ""}
          </span>
        </p>
      )}

      <ul className="max-h-44 divide-y divide-ink-100 overflow-y-auto rounded-2xl border border-ink-100 bg-white" aria-label="Files to send">
        {files.map((file, index) => (
          <li key={`${file.name}-${index}`} className="flex items-center gap-3 px-3.5 py-2.5">
            <FileIcon mimeType={file.type} name={file.name} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink-900">{file.name}</p>
              <p className="tabular text-xs text-ink-500">{formatBytes(file.size)}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={code} label="Copy code" className="btn btn-primary" />
        <button type="button" className="btn btn-outline" onClick={share}>
          <Icon name="share" className="h-4 w-4" /> Share
        </button>
        <button type="button" className="btn btn-ghost" onClick={onEdit} disabled={busy}>
          Change files
        </button>
      </div>

      <p className="text-center text-xs text-ink-400">
        Files go straight from this device to the other one.{" "}
        <button type="button" className="font-semibold text-signal-600 hover:underline" onClick={onUseLink} disabled={busy}>
          Send with a link instead
        </button>
      </p>
    </div>
  );
}
