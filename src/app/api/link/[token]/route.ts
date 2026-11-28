import { guard, ok } from "@/lib/http";
import { getFilesFor, getTransferByToken, toPublicView } from "@/lib/transfers";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

/** Public metadata for a share-link page. File names are hidden once the transfer expires. */
export async function GET(_req: Request, { params }: Ctx) {
  return guard(async () => {
    const { token } = await params;
    const transfer = await getTransferByToken(token);
    if (!transfer) {
      return ok({ error: { code: "not_found", message: "This link doesn't point to a transfer." } }, { status: 404 });
    }
    const files = transfer.status === "active" ? await getFilesFor(transfer.id) : [];
    return ok({ transfer: toPublicView(transfer, files) });
  });
}
