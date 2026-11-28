import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkReceiver } from "@/components/transfer/LinkReceiver";
import { SUPPORT_EMAIL } from "@/lib/config";
import { getFilesFor, getTransferByToken, toPublicView } from "@/lib/transfers";

export const metadata: Metadata = {
  title: "Incoming files",
  description: "Download the files shared with you via Beam.",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function LinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const transfer = await getTransferByToken(token);
  if (!transfer) notFound();
  const files = transfer.status === "active" ? await getFilesFor(transfer.id) : [];
  return (
    <main className="container-x py-10 lg:py-16">
      <LinkReceiver initial={toPublicView(transfer, files)} token={token} />
      <p className="mt-6 text-center text-xs text-ink-400">
        Shared with Beam · files expire automatically · report abuse:{" "}
        <a href={`mailto:${SUPPORT_EMAIL}?subject=Report%20a%20link`} className="underline hover:text-ink-700">
          {SUPPORT_EMAIL}
        </a>
      </p>
    </main>
  );
}
