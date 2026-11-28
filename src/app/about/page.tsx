import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/config";

export const metadata: Metadata = { title: "About" };

const VALUES = [
  { icon: "key" as const, title: "Code first", text: "Read out six digits and the file lands on the other device. That is the whole idea." },
  { icon: "lock" as const, title: "Private by design", text: "Files have a lifetime, not a home. Codes last 10 minutes, links at most 7 days, then everything is deleted." },
  { icon: "globe" as const, title: "Open to everyone", text: "Free for all, with the same limits. No account, no app store, no plugin. A browser and a file is all it takes." },
];

export default function AboutPage() {
  return (
    <main className="container-x py-12 lg:py-20">
      <header className="mx-auto max-w-3xl text-center">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral-600">About</p>
        <h1 className="mt-3 text-3xl font-bold text-ink-950 sm:text-5xl">Files should move at the speed of a conversation.</h1>
        <p className="mt-5 text-lg leading-relaxed text-ink-600">
          {APP_NAME} started with a simple annoyance: getting a file from your laptop to your phone, or to a friend across
          town, meant emailing it to yourself, digging out a cable or signing up for yet another cloud drive. We built the
          tool we wanted: pick a file, read out six digits, done.
        </p>
      </header>

      <div className="mx-auto mt-12 grid max-w-4xl gap-5 md:grid-cols-3">
        {VALUES.map((value) => (
          <div key={value.title} className="card p-6">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-coral-100 text-coral-600">
              <Icon name={value.icon} className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-lg font-bold text-ink-950">{value.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">{value.text}</p>
          </div>
        ))}
      </div>

      <div className="card mx-auto mt-10 flex max-w-4xl flex-col items-start gap-4 bg-ink-950 p-8 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold">Say hello</h2>
          <p className="mt-1 text-sm text-ink-300">Questions, feedback or a file that's too big even for us?</p>
        </div>
        <a href={`mailto:${SUPPORT_EMAIL}`} className="btn btn-coral shrink-0">
          <Icon name="mail" /> Email us
        </a>
      </div>

      <p className="mt-10 text-center text-sm text-ink-500">
        <Link href="/help" className="font-semibold text-signal-600 hover:underline">
          Read the help center
        </Link>{" "}
        or{" "}
        <Link href="/api-docs" className="font-semibold text-signal-600 hover:underline">
          explore the API
        </Link>
        .
      </p>
    </main>
  );
}
