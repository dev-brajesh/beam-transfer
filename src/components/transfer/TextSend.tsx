"use client";

import { useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/ui/CopyButton";
import { Countdown, useHost, useNow, useOrigin } from "@/components/ui/Countdown";
import { Icon } from "@/components/ui/Icon";
import { QrCode } from "@/components/ui/QrCode";
import { useToast } from "@/components/ui/Toast";
import { MAX_TEXT_LENGTH, formatCode } from "@/lib/config";
import { addHistoryEntry, markHistoryDownloaded } from "@/lib/history";
import { plural, timeLeft } from "@/lib/format";

export type SendTab = "file" | "text";

/** The two ways to use the Send box. The "file" tab holds the original, untouched file flow. */
export function SendTabs({ tab, disabled = false, onChange }: { tab: SendTab; disabled?: boolean; onChange: (tab: SendTab) => void }) {
  const options = [
    { value: "file" as const, icon: "file" as const, label: "Send File" },
    { value: "text" as const, icon: "message" as const, label: "Send Link / Message" },
  ];
  return (
    <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-ink-100/80 p-1.5" role="tablist" aria-label="What to send">
      {options.map((option) => {
        const active = tab === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`flex items-center justify-center gap-2 rounded-xl px-2.5 py-2.5 text-sm font-bold transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-60 ${
              active ? "bg-white text-ink-950 shadow-card ring-1 ring-ink-100" : "text-ink-500 hover:bg-white/50 hover:text-ink-800"
            }`}
          >
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${active ? "bg-ink-950 text-white" : "bg-ink-200 text-ink-600"}`}>
              <Icon name={option.icon} className="h-4 w-4" />
            </span>
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface SharedText {
  id: string;
  token: string;
  key: string;
  expiresAt: string;
  serverNow: string;
  status: string;
  downloadCount: number;
}

/**
 * "Send Link / Message": the sender types a message or pastes a link, presses
 * Send, and gets a 6-digit code. The text is stored on the server for ten
 * minutes, so the receiver doesn't need this tab to stay open.
 */
export function TextSend() {
  const toast = useToast();
  const origin = useOrigin();
  const site = useHost();
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"compose" | "sending" | "shared">("compose");
  const [error, setError] = useState("");
  const [shared, setShared] = useState<SharedText | null>(null);
  const runRef = useRef(0);

  const now = useNow(1000, shared?.serverNow);
  const trimmed = text.trim();
  const tooLong = trimmed.length > MAX_TEXT_LENGTH;
  const expired = Boolean(shared && (shared.status !== "active" || timeLeft(shared.expiresAt, now).expired));

  useEffect(() => () => void (runRef.current += 1), []);

  // Live status: this page updates by itself once the other device opens the message.
  useEffect(() => {
    if (!shared || expired) return;
    const tick = async () => {
      try {
        const response = await fetch(`/api/transfers/${shared.id}?token=${encodeURIComponent(shared.token)}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { owner?: boolean; transfer?: Partial<SharedText> };
        const latest = data.transfer;
        if (data.owner && latest) {
          if ((latest.downloadCount ?? 0) > 0) markHistoryDownloaded(shared.id);
          setShared((prev) =>
            prev
              ? {
                  ...prev,
                  downloadCount: latest.downloadCount ?? prev.downloadCount,
                  status: latest.status ?? prev.status,
                  expiresAt: latest.expiresAt ?? prev.expiresAt,
                  serverNow: latest.serverNow ?? prev.serverNow,
                }
              : prev,
          );
        }
      } catch {
        // Transient network error; the next tick retries.
      }
    };
    const timer = window.setInterval(tick, 4000);
    return () => window.clearInterval(timer);
  }, [shared?.id, expired]);

  const send = async () => {
    if (phase === "sending" || !trimmed || tooLong) return;
    const run = ++runRef.current;
    setPhase("sending");
    setError("");
    try {
      const response = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "key", payloadType: "text", content: trimmed }),
      });
      const data = (await response.json().catch(() => null)) as { transfer?: SharedText; error?: { message?: string } } | null;
      if (run !== runRef.current) return;
      if (!response.ok || !data?.transfer?.key) {
        setPhase("compose");
        setError(data?.error?.message ?? "Couldn't create a code. Please try again.");
        return;
      }
      const created = { ...data.transfer, downloadCount: 0 };
      addHistoryEntry({
        id: created.id,
        direction: "sent",
        kind: "message",
        title: "Message",
        detail: trimmed.length > 60 ? `${trimmed.slice(0, 60)}…` : trimmed,
        code: created.key,
        url: null,
        token: created.token,
        createdAt: Date.now(),
        expiresAt: Date.parse(created.expiresAt),
        downloadedAt: null,
      });
      setShared(created);
      setPhase("shared");
      toast.success("Your code is ready");
    } catch {
      if (run !== runRef.current) return;
      setPhase("compose");
      setError("Network error. Check your connection and try again.");
    }
  };

  const share = async () => {
    if (!shared) return;
    const note = `Open ${site}, tap Receive and enter the code ${formatCode(shared.key)}.`;
    const url = `${origin}/receive?key=${shared.key}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Beam", text: note, url });
        return;
      }
      await navigator.clipboard.writeText(`${note} ${url}`.trim());
      toast.success("Copied", "Paste it into a chat or an email.");
    } catch {
      // The share sheet was dismissed.
    }
  };

  if (phase === "shared" && shared) {
    const code = shared.key;
    const opened = shared.downloadCount > 0;
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-8">
          <div className={expired ? "opacity-50" : ""}>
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
          {!expired && (
            <div className="flex flex-col items-center gap-2">
              <QrCode value={`${origin || "https://beam.app"}/receive?key=${code}`} size={120} label="QR code: scan on the other device to read this message" />
              <p className="text-xs font-medium text-ink-500">Scan on the other device</p>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-ink-50 p-4" aria-live="polite">
          {expired ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-600">
                <Icon name="clock" className="h-4 w-4" /> This code expired
              </p>
              <p className="max-w-xs text-xs leading-relaxed text-ink-600">Messages are deleted after 10 minutes. Send it again to get a new code.</p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void send()}>
                <Icon name="refresh" /> Send again
              </button>
            </div>
          ) : opened ? (
            <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-mint-600">
              <Icon name="check" className="h-4 w-4" strokeWidth={3} />
              Opened on {shared.downloadCount} {plural(shared.downloadCount, "device", "devices")} — this code still works for 10 minutes
            </p>
          ) : (
            <div className="flex flex-col items-center gap-1.5 text-center">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-800">
                <span className="h-2 w-2 animate-pulse rounded-full bg-coral-500" />
                Waiting for the other device…
              </p>
              <p className="text-xs text-ink-500">You can close this tab: the message waits on the server for 10 minutes.</p>
            </div>
          )}
        </div>

        {!expired && !opened && (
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

        <div>
          <p className="label">Your message</p>
          <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl border border-ink-100 bg-white p-3.5 text-sm leading-relaxed text-ink-800">{trimmed}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CopyButton text={code} label="Copy code" className="btn btn-primary" />
          <button type="button" className="btn btn-outline" onClick={share}>
            <Icon name="share" className="h-4 w-4" /> Share
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setPhase("compose")}>
            Edit message
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <label htmlFor="send-text" className="label">
          Message or link
        </label>
        <textarea
          id="send-text"
          className="input min-h-[136px] resize-y text-[15px] leading-relaxed"
          placeholder="Type a message, or paste a link such as example.com"
          value={text}
          disabled={phase === "sending"}
          aria-describedby="send-text-count"
          onChange={(event) => {
            setText(event.target.value);
            setError("");
          }}
        />
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <p className="text-xs text-ink-400">The code works for 10 minutes, just like for files.</p>
          <p id="send-text-count" className={`tabular shrink-0 text-xs ${tooLong ? "font-semibold text-rose-500" : "text-ink-400"}`}>
            {text.length}/{MAX_TEXT_LENGTH}
          </p>
        </div>
      </div>

      {tooLong && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-rose-100/60 px-3.5 py-2.5 text-sm font-medium text-rose-500">
          <Icon name="alert" className="h-4 w-4 shrink-0" /> Messages can be up to {MAX_TEXT_LENGTH} characters long.
        </p>
      )}
      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-100/60 px-3.5 py-2.5 text-sm font-medium text-rose-500">
          <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      <button type="button" className="btn btn-primary btn-lg w-full" onClick={send} disabled={phase === "sending" || !trimmed || tooLong}>
        <Icon name={phase === "sending" ? "refresh" : "key"} className={phase === "sending" ? "animate-spin" : ""} />
        {phase === "sending" ? "Creating code…" : "Send"}
      </button>

      <ol className="grid gap-2 text-sm text-ink-700 sm:grid-cols-3 sm:gap-3">
        {[
          <>Open <strong className="text-ink-950">{site || "this website"}</strong> on the other device</>,
          <>Tap <strong className="text-ink-950">Receive</strong></>,
          <>Type the <strong className="text-ink-950">6-digit code</strong></>,
        ].map((step, index) => (
          <li key={index} className="flex items-start gap-2.5 rounded-2xl border border-ink-100 bg-white p-3">
            <span className="display grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink-950 text-[11px] font-bold text-white">{index + 1}</span>
            <span className="leading-snug">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
