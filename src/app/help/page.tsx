import type { Metadata } from "next";
import Link from "next/link";
import { FaqItem } from "@/components/site/HomeSections";
import { Icon } from "@/components/ui/Icon";
import { HELP_SECTIONS } from "@/lib/faq";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/config";

export const metadata: Metadata = {
  title: "Help center",
  description: "How to send a file from one device and receive it on another with a 6-digit code, plus answers about links, expiry and security.",
};

const GUIDES = [
  { icon: "upload" as const, title: "Send a file", text: "Drop files on the box and a 6-digit code appears. Tell the other device the code." },
  { icon: "key" as const, title: "Receive with a code", text: "Open this website on the other device, tap Receive, type the 6 digits." },
  { icon: "link" as const, title: "Send with a link", text: "For someone who isn't ready now. Links can last up to 7 days." },
];

export default function HelpPage() {
  return (
    <main className="container-x py-12 lg:py-20">
      <header className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral-600">Help center</p>
        <h1 className="mt-3 text-3xl font-bold text-ink-950 sm:text-5xl">How can we help?</h1>
        <p className="mt-4 text-lg text-ink-600">Everything about codes, links, expiry and security, in plain language.</p>
      </header>

      <div className="mx-auto mt-10 grid max-w-4xl gap-4 md:grid-cols-3">
        {GUIDES.map((guide) => (
          <Link key={guide.title} href={guide.title.startsWith("Receive") ? "/receive" : "/"} className="card flex flex-col gap-3 p-5 transition-transform hover:-translate-y-0.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-signal-50 text-signal-600">
              <Icon name={guide.icon} className="h-5 w-5" />
            </span>
            <h2 className="font-bold text-ink-950">{guide.title}</h2>
            <p className="text-sm leading-relaxed text-ink-600">{guide.text}</p>
          </Link>
        ))}
      </div>

      <div className="mx-auto mt-14 max-w-4xl">
        {HELP_SECTIONS.map((section) => (
          <section key={section.title} className="mb-10">
            <h2 className="mb-4 text-xl font-bold text-ink-950">{section.title}</h2>
            <div className="grid gap-3">
              {section.items.map((item) => (
                <FaqItem key={`${section.title}-${item.q}`} {...item} />
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="card mx-auto flex max-w-4xl flex-col items-start gap-4 bg-ink-950 p-8 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold">Still stuck?</h2>
          <p className="mt-1 text-sm text-ink-300">Send us a note and a real person will reply.</p>
        </div>
        <a href={`mailto:${SUPPORT_EMAIL}`} className="btn btn-coral shrink-0">
          <Icon name="mail" /> Email support
        </a>
      </div>
      <p className="mt-8 text-center text-sm text-ink-500">
        Ready to try it?{" "}
        <Link href="/" className="font-semibold text-signal-600 hover:underline">
          Send a file with {APP_NAME}
        </Link>
      </p>
    </main>
  );
}
