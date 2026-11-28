import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/Icon";
import { FAQ, type FaqEntry } from "@/lib/faq";

export function FaqItem({ q, a }: FaqEntry) {
  return (
    <details className="group rounded-2xl border border-ink-100 bg-white p-5 transition-shadow open:shadow-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-semibold text-ink-950 [&::-webkit-details-marker]:hidden">
        {q}
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink-100 text-ink-600 transition-transform duration-200 group-open:rotate-45">
          <Icon name="plus" className="h-4 w-4" />
        </span>
      </summary>
      <p className="mt-3 pr-9 text-sm leading-relaxed text-ink-600">{a}</p>
    </details>
  );
}

function SectionHeading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral-600">{eyebrow}</p>
      <h2 className="mt-3 text-2xl font-bold text-ink-950 sm:text-4xl">{title}</h2>
      {text && <p className="mt-3 text-base leading-relaxed text-ink-600">{text}</p>}
    </div>
  );
}

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: "zap", title: "Free, no sign-up", text: "Open the page, pick a file, send. No account and no cost, for everyone." },
  { icon: "sparkle", title: "Original quality", text: "We never compress, resize or convert. What you send is what gets downloaded." },
  { icon: "lock", title: "Private by design", text: "With a code, files travel directly between the two devices over an encrypted connection. Nothing is stored." },
  { icon: "clock", title: "Expires automatically", text: "Codes last 10 minutes, links up to 7 days. Files are deleted when time is up." },
  { icon: "refresh", title: "Works on most networks", text: "If a network blocks a direct connection, the encrypted traffic is relayed instead. Links cover the rest." },
  { icon: "globe", title: "Works on any device", text: "Chrome, Safari, Firefox or Edge, on desktop, phone or tablet. No apps needed." },
];

export function FeaturesSection() {
  return (
    <section className="border-y border-ink-100 bg-paper-2">
      <div className="container-wide py-14 lg:py-20">
        <SectionHeading eyebrow="Why Beam" title="Everything you need to move a file. Nothing you don't." />
        <div className="mx-auto mt-10 grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="flex gap-4 rounded-2xl p-4 transition-colors hover:bg-paper">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-signal-50 text-signal-600">
                <Icon name={feature.icon} className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-bold text-ink-950">{feature.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-600">{feature.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FaqSection() {
  return (
    <section className="container-wide py-14 lg:py-20">
      <SectionHeading eyebrow="Questions" title="Answers before you ask" />
      <div className="mx-auto mt-10 grid max-w-4xl gap-3 md:grid-cols-2">
        {FAQ.map((item) => (
          <FaqItem key={item.q} {...item} />
        ))}
      </div>
      <p className="mt-8 text-center text-sm text-ink-500">
        Still curious?{" "}
        <Link href="/help" className="font-semibold text-signal-600 hover:underline">
          Read the help center
        </Link>
      </p>
    </section>
  );
}
