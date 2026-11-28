import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SentPanel } from "@/components/transfer/SentPanel";
import { Icon } from "@/components/ui/Icon";
import { getDeviceKey } from "@/lib/device";
import { getFilesFor, getTransferById, isOwner, toOwnerView } from "@/lib/transfers";

export const metadata: Metadata = {
  title: "Your transfer",
  description: "Share the code or link for your transfer.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Only the sender can open this page: the secret token in the URL or the device cookie proves it. */
export default async function SentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const [{ id }, { token }] = await Promise.all([params, searchParams]);
  const deviceKey = await getDeviceKey();
  const transfer = await getTransferById(id);
  if (!transfer || !isOwner(transfer, { deviceKey, token })) notFound();
  const files = await getFilesFor(transfer.id);

  return (
    <main className="container-x py-6 lg:py-12">
      <Link
        href="/"
        className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 transition-colors hover:text-ink-900"
      >
        <Icon name="arrow-left" className="h-4 w-4" /> Back to home
      </Link>
      <SentPanel initial={toOwnerView(transfer, files)} />
    </main>
  );
}
