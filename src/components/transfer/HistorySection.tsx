"use client";

import Link from "next/link";
import { useState } from "react";
import { CopyButton } from "@/components/ui/CopyButton";
import { useNow } from "@/components/ui/Countdown";
import { Icon, type IconName } from "@/components/ui/Icon";
import { formatCode } from "@/lib/config";
import { clearHistory, historyStatus, useHistory, type HistoryEntry, type HistoryStatus } from "@/lib/history";

/** How many transfers are listed before "View all". */
const RECENT_COUNT = 4;

const KIND: Record<HistoryEntry["kind"], { label: string; icon: IconName }> = {
  file: { label: "File", icon: "file" },
  message: { label: "Message", icon: "message" },
  link: { label: "Link", icon: "link" },
};

const STATUS: Record<HistoryStatus, { label: string; icon: IconName; className: string }> = {
  active: { label: "Active", icon: "clock", className: "bg-mint-100 text-mint-600" },
  downloaded: { label: "Downloaded", icon: "check", className: "bg-signal-100 text-signal-600" },
  expired: { label: "Expired", icon: "clock", className: "bg-amber-100 text-amber-600" },
};

function timeOf(timestamp: number): string {
  return new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" }).format(new Date(timestamp));
}

/**
 * "Recent transfers": a normal section under the hero that lists what this tab
 * has sent and received, in the style of the old "Pick up where you left off"
 * block.
 *
 * It reads this tab's session history only, never the database. So it stays
 * hidden until the first transfer of the session, and is gone for good when
 * the tab is closed.
 */
export function HistorySection() {
  const entries = useHistory();
  // "Active" turns into "Expired" with the clock, so re-check every so often.
  const now = useNow(15000);
  const [showAll, setShowAll] = useState(false);

  // Nothing to show until this tab has seen its first transfer.
  if (entries.length === 0) return null;

  const visible = showAll ? entries : entries.slice(0, RECENT_COUNT);
  const canExpand = entries.length > RECENT_COUNT;

  return (
    <section className="container-wide animate-fade-up pb-14" aria-labelledby="recent-transfers">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral-600">Pick up where you left off</p>
          <h2 id="recent-transfers" className="mt-2 text-2xl font-bold text-ink-950">
            Recent transfers
          </h2>
          <p className="mt-1 text-xs text-ink-500">From this tab only. The list is cleared when you close the tab.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canExpand && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-expanded={showAll}
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? "Show less" : "View all"}
              <Icon name={showAll ? "chevron-down" : "arrow-right"} className={`h-4 w-4 ${showAll ? "rotate-180" : ""}`} />
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              clearHistory();
              setShowAll(false);
            }}
          >
            Clear
          </button>
        </div>
      </div>

      <ul className="grid gap-3 md:grid-cols-2">
        {visible.map((entry) => (
          <HistoryCard key={entry.id} entry={entry} now={now} />
        ))}
      </ul>
    </section>
  );
}

function HistoryCard({ entry, now }: { entry: HistoryEntry; now: number }) {
  const status = historyStatus(entry, now);
  const kind = KIND[entry.kind];
  const copyValue = entry.url ?? entry.code ?? null;

  return (
    <li className="card flex flex-col gap-3 p-4 transition-shadow hover:shadow-float">
      <div className="flex items-start gap-3">
        <span
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-[0.7rem] ${
            entry.direction === "sent" ? "bg-coral-100 text-coral-600" : "bg-signal-100 text-signal-600"
          }`}
        >
          <Icon name={kind.icon} className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink-950">{entry.title}</p>
          <p className="tabular mt-0.5 truncate text-xs text-ink-500">{entry.detail}</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-ink-600">
          <Icon name={kind.icon} className="h-3 w-3" />
          {kind.label}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-500">
        <span className="inline-flex items-center gap-1 font-medium">
          {entry.direction === "sent" ? "Sent" : "Received"} · {timeOf(entry.createdAt)}
        </span>
        {entry.code && (
          <span className="tabular font-mono text-sm font-bold tracking-[0.08em] text-coral-600">{formatCode(entry.code)}</span>
        )}
        <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS[status].className}`}>
          <Icon name={STATUS[status].icon} className="h-3 w-3" strokeWidth={3} />
          {status === "downloaded" && entry.direction === "received" ? "Received" : STATUS[status].label}
        </span>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-ink-100 pt-3">
        {entry.token && (
          <Link href={`/sent/${entry.id}?token=${encodeURIComponent(entry.token)}`} className="btn btn-ghost btn-sm">
            Open <Icon name="arrow-right" className="h-3.5 w-3.5" />
          </Link>
        )}
        {copyValue && (
          <CopyButton text={copyValue} label={entry.url ? "Copy link" : "Copy code"} className="btn btn-outline btn-sm" />
        )}
      </div>
    </li>
  );
}
