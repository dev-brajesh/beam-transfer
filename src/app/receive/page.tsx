import type { Metadata } from "next";
import Link from "next/link";
import { ReceiveWidget } from "@/components/transfer/ReceiveWidget";
import { Icon } from "@/components/ui/Icon";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = {
  title: "Receive files with a code",
  description: "Enter the 6-digit code and the files come straight from the sender's device to this one.",
};

export const dynamic = "force-dynamic";

export default async function ReceivePage({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key } = await searchParams;
  return (
    <main className="container-x py-8 lg:py-16">
      <div className="mx-auto max-w-xl">
        <div className="mb-6 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-coral-500 text-white shadow-key">
            <Icon name="download" className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-2xl font-bold text-ink-950 sm:text-3xl">Receive files</h1>
          <p className="mt-2 text-ink-600">Ask the sender for the 6-digit code and enter it below.</p>
        </div>
        <div className="card p-5 sm:p-8">
          <ReceiveWidget initialKey={key ?? ""} />
        </div>
        <ul className="mt-6 grid gap-3 text-sm text-ink-600 sm:grid-cols-2">
          {[
            { icon: "qr" as const, text: "On a phone? Scan the QR code on the sender's screen instead of typing." },
            { icon: "clock" as const, text: "Codes work for 10 minutes after the sender creates them." },
            { icon: "monitor" as const, text: "The sender's tab must stay open until your download finishes." },
            { icon: "lock" as const, text: "Files come straight from the sender's device over an encrypted connection. Nothing is stored." },
          ].map((tip) => (
            <li key={tip.text} className="flex items-start gap-2.5">
              <Icon name={tip.icon} className="mt-0.5 h-4 w-4 shrink-0 text-signal-600" />
              <span>{tip.text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-center text-sm text-ink-500">
          Want to send something instead?{" "}
          <Link href="/" className="font-semibold text-signal-600 hover:underline">
            Send files with {APP_NAME}
          </Link>
        </p>
      </div>
    </main>
  );
}
