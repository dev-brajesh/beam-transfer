"use client";

import { useEffect, useState } from "react";
import { ReceiveWidget } from "@/components/transfer/ReceiveWidget";
import { SendWidget } from "@/components/transfer/SendWidget";
import { Icon } from "@/components/ui/Icon";
import { TransferIllustration } from "./TransferIllustration";

type Tab = "send" | "receive";

/**
 * Two columns, side by side. LEFT: the headline, the subtext, the three
 * checkmarks and the sender → receiver illustration underneath. RIGHT: the
 * transfer card. The split is 40 / 60, so the card is the wider half and the
 * focal point while both stay next to each other.
 *
 * The two columns apply from 640px up. That width is in pixels on purpose, so
 * the layout doesn't depend on the browser's base font size or on display
 * scaling. Only on phones (below 640px) does it fall back to one column.
 */
export function HomeHero() {
  const [tab, setTab] = useState<Tab>("send");

  // "/#receive" deep-links straight to the Receive tab (handy for sharing).
  useEffect(() => {
    const apply = () => {
      if (window.location.hash === "#receive") setTab("receive");
      else if (window.location.hash === "#send") setTab("send");
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  return (
    <section id="send" className="relative scroll-mt-20 overflow-hidden">
      <div
        className="paper-grid absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_80%_70%_at_50%_0%,black,transparent)]"
        aria-hidden="true"
      />
      <div className="container-wide relative grid gap-6 pb-10 pt-6 min-[640px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] min-[640px]:items-center lg:gap-10 lg:pb-16 lg:pt-12">
        {/* LEFT: the story, with the illustration under the text. */}
        <div className="flex flex-col gap-4 min-[640px]:gap-5">
          <div>
            <span className="chip mb-4 hidden w-fit border-signal-200 bg-white text-signal-700 min-[1024px]:inline-flex">
              <Icon name="zap" className="h-3.5 w-3.5" /> Free · no sign-up · up to 10 GB
            </span>
            <h1 className="text-[clamp(2.1rem,8.5vw,3rem)] font-bold leading-[1.05] text-ink-950 min-[640px]:text-[clamp(1.5rem,3.6vw,2.5rem)] min-[1024px]:text-[clamp(2.25rem,4.2vw,3.5rem)] min-[1024px]:leading-[1.03]">
              Send big files <span className="text-coral-500">anywhere</span>, without the wait.
            </h1>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-600 min-[1024px]:mt-4 min-[1024px]:text-lg">
              Send from one device and receive on another with a 6-digit code. Files go straight between the two — free, no
              account, up to 10 GB.
            </p>
          </div>
          <ul className="hidden flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-ink-700 min-[640px]:flex">
            {["No account needed", "Any file type", "Expires automatically"].map((label) => (
              <li key={label} className="flex items-center gap-1.5">
                <Icon name="check" className="h-4 w-4 text-mint-600" strokeWidth={3} />
                {label}
              </li>
            ))}
          </ul>
          <TransferIllustration className="hidden w-full min-[640px]:block" />
        </div>

        {/* RIGHT: the transfer card. */}
        <div className="card p-4 shadow-float ring-1 ring-ink-100 min-[640px]:p-5 lg:p-7">
          <div className="mb-5 grid grid-cols-2 gap-1 rounded-2xl bg-ink-50 p-1" role="tablist" aria-label="Send or receive">
            {(
              [
                ["send", "upload", "Send files"],
                ["receive", "download", "Receive"],
              ] as const
            ).map(([value, icon, label]) => {
              const active = tab === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(value)}
                  className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-all duration-200 ${
                    active ? "bg-white text-ink-950 shadow-card ring-1 ring-ink-100" : "text-ink-500 hover:text-ink-800"
                  }`}
                >
                  <Icon name={icon} className="h-4 w-4" />
                  {label}
                </button>
              );
            })}
          </div>
          {tab === "send" ? <SendWidget /> : <ReceiveWidget />}
        </div>
      </div>
    </section>
  );
}
