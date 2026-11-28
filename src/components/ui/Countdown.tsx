"use client";

import { useEffect, useState } from "react";
import { serverNow, syncClock } from "@/lib/clock";
import { timeLeft } from "@/lib/format";
import { Icon } from "./Icon";

/**
 * Re-renders on an interval and returns "now" on the server's clock.
 *
 * `anchorIso` is the server timestamp that shipped with the payload (identical
 * in the server HTML and the first client render), so time-based text never
 * causes a hydration mismatch, and a device with a wrong clock can't show a
 * code as expired while the server still accepts it.
 */
export function useNow(intervalMs = 1000, anchorIso?: string | null): number {
  const [now, setNow] = useState<number>(() => {
    const anchored = anchorIso ? Date.parse(anchorIso) : Number.NaN;
    return Number.isFinite(anchored) ? anchored : serverNow();
  });

  useEffect(() => {
    syncClock(anchorIso);
    setNow(serverNow());
    const id = window.setInterval(() => setNow(serverNow()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs, anchorIso]);

  return now;
}

/** window.location.origin, but only after hydration. */
export function useOrigin(): string {
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  return origin;
}

/** e.g. "beam.example" — what a person would type on the other device. */
export function useHost(): string {
  const [host, setHost] = useState("");
  useEffect(() => {
    setHost(window.location.host);
  }, []);
  return host;
}

export function Countdown({
  expiresAt,
  anchor,
  className = "",
  compact = false,
}: {
  expiresAt: string | number | Date;
  anchor?: string | null;
  className?: string;
  compact?: boolean;
}) {
  const now = useNow(1000, anchor);
  const left = timeLeft(expiresAt, now);
  if (left.expired) {
    return (
      <span className={`inline-flex items-center gap-1.5 font-semibold text-rose-500 ${className}`}>
        <Icon name="clock" className="h-4 w-4" />
        Expired
      </span>
    );
  }
  const urgent = left.total < 60;
  return (
    <span
      className={`tabular inline-flex items-center gap-1.5 font-semibold ${urgent ? "text-rose-500" : "text-ink-700"} ${className}`}
    >
      <Icon name="clock" className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
      {compact ? left.short : `${left.label} left`}
    </span>
  );
}

/** Circular progress ring for the code lifetime. */
export function CountdownRing({
  expiresAt,
  anchor,
  totalSeconds,
  size = 56,
  stroke = 5,
  children,
}: {
  expiresAt: string | number | Date;
  anchor?: string | null;
  totalSeconds: number;
  size?: number;
  stroke?: number;
  children?: React.ReactNode;
}) {
  const now = useNow(500, anchor);
  const remaining = Math.max(0, (new Date(expiresAt).getTime() - now) / 1000);
  const ratio = Math.max(0, Math.min(1, remaining / Math.max(1, totalSeconds)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const urgent = remaining < 60;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--color-ink-100)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={urgent ? "var(--color-rose-500)" : "var(--color-coral-500)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          style={{ transition: "stroke-dashoffset 0.6s linear" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}
