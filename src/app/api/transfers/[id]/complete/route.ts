import { getDeviceKey } from "@/lib/device";
import { HttpError, guard, ok } from "@/lib/http";
import { completeTransfer, getFilesFor, getTransferById, isOwner, toOwnerView } from "@/lib/transfers";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Called by the sender once every file has finished uploading. Activates the transfer and mints the code. */
export async function POST(req: Request, { params }: Ctx) {
  return guard(async () => {
    const { id } = await params;
    const token = req.headers.get("x-transfer-token");
    const deviceKey = await getDeviceKey();
    const transfer = await getTransferById(id);
    if (!transfer || transfer.status === "deleted") throw new HttpError(404, "Transfer not found.", "not_found");
    if (!isOwner(transfer, { deviceKey, token })) {
      throw new HttpError(403, "You don't have permission to finish this transfer.", "forbidden");
    }
    const updated = await completeTransfer(transfer);
    const files = await getFilesFor(updated.id);
    return ok({ transfer: toOwnerView(updated, files) });
  });
}
