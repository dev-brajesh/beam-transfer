import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Privacy & terms" };

const PRIVACY = [
  {
    title: "What we store",
    text: "Code transfers never touch our servers: files travel directly between the two devices. Link transfers are stored only for the lifetime of the link and deleted automatically when it expires or reaches its download limit. We keep transfer details (file names, sizes, timestamps, download counts) so you can see your recent transfers, and remove them after a week at most.",
  },
  {
    title: "Cookies",
    text: "We use a single first-party cookie: a random ID that lets this browser recognise the transfers it started. There are no accounts, no advertising and no analytics trackers.",
  },
  {
    title: "Security",
    text: "All traffic is encrypted with TLS. Each file is checked for completeness when it is uploaded. Share links contain an unguessable token, and 6-digit codes expire after ten minutes with lookup attempts rate limited.",
  },
];

const TERMS = [
  {
    title: "Acceptable use",
    text: "Only upload files you have the right to share. Do not use the service for malware, illegal content, or material that infringes the rights of others.",
  },
  {
    title: "Availability",
    text: "The service is provided as-is, without warranties. Transfers are temporary by design: keep your own copies of anything important.",
  },
  {
    title: "Changes",
    text: "We may update limits, features or these documents. Continued use after a change means you accept the updated terms.",
  },
];

function Block({ title, text }: { title: string; text: string }) {
  return (
    <div className="card p-5 sm:p-6">
      <h3 className="text-lg font-bold text-ink-950">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-600">{text}</p>
    </div>
  );
}

export default function LegalPage() {
  return (
    <main className="container-x py-12 lg:py-20">
      <header className="mx-auto max-w-2xl text-center">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral-600">Legal</p>
        <h1 className="mt-3 text-3xl font-bold text-ink-950 sm:text-5xl">Privacy & terms</h1>
        <p className="mt-4 text-ink-600">The short, honest version.</p>
      </header>

      <div className="mx-auto mt-12 max-w-3xl">
        <h2 className="text-2xl font-bold text-ink-950">Privacy policy</h2>
        <div className="mt-4 grid gap-4">
          {PRIVACY.map((item) => (
            <Block key={item.title} {...item} />
          ))}
        </div>
        <h2 className="mt-12 text-2xl font-bold text-ink-950">Terms of service</h2>
        <div className="mt-4 grid gap-4">
          {TERMS.map((item) => (
            <Block key={item.title} {...item} />
          ))}
        </div>
        <p className="mt-10 text-sm text-ink-500">
          Questions?{" "}
          <Link href="/about" className="font-semibold text-signal-600 hover:underline">
            Get in touch
          </Link>
          . Back to{" "}
          <Link href="/" className="font-semibold text-signal-600 hover:underline">
            {APP_NAME}
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
