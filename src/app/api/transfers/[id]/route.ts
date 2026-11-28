import { eq } from "drizzle-orm";
import { db } from "@/db";
import { transfers, type TransferRow } from "@/db/schema";
import { downloadById, expiryById } from "@/lib/config";
import { getDeviceKey } from "@/lib/device";
import { HttpError, guard, ok, readJson } from "@/lib/http";
import {
  deleteTransfer,
  getFilesFor,
  getTransferById,
  isOwner,
  toOwnerView,
  toPublicView,
} from "@/lib/transfers";
import { asString } from "@/lib/validation";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function loadOwned(req: Request, id: string): Promise<TransferRow> {
  const deviceKey = await getDeviceKey();
  const token = req.headers.get("x-transfer-token") ?? new URL(req.url).searchParams.get("token");
  const transfer = await getTransferById(id);
  if (!transfer || transfer.status === "deleted") throw new HttpError(404, "Transfer not found.", "not_found");
  if (!isOwner(transfer, { deviceKey, token })) {
    throw new HttpError(403, "You don't have permission to change this transfer.", "forbidden");
  }
  return transfer;
}

export async function GET(req: Request, { params }: Ctx) {
  return guard(async () => {
    const { id } = await params;
    const deviceKey = await getDeviceKey();
    const token = new URL(req.url).searchParams.get("token");
    const transfer = await getTransferById(id);
    if (!transfer || transfer.status === "deleted") throw new HttpError(404, "Transfer not found.", "not_found");

    const owner = isOwner(transfer, { deviceKey, token });
    const files = await getFilesFor(transfer.id);
    if (owner) return ok({ owner: true, transfer: toOwnerView(transfer, files) });
    const view = toPublicView(transfer, files);
    return ok({ owner: false, transfer: transfer.status === "active" ? view : { ...view, files: [] } });
  });
}

/** The sender can change the message, link validity and download limit while a link is live. */
export async function PATCH(req: Request, { params }: Ctx) {
  return guard(async () => {
    const { id } = await params;
    const transfer = await loadOwned(req, id);
    if (transfer.status !== "active" || transfer.type !== "link") {
      throw new HttpError(409, "This transfer can no longer be changed.", "not_active");
    }

    const body = await readJson(req);
    const patch: Partial<TransferRow> = { updatedAt: new Date() };

    if ("message" in body) {
      patch.message = asString(body.message, 200) || null;
    }
    if ("expiry" in body) {
      const option = expiryById(asString(body.expiry, 16));
      if (!option) throw new HttpError(400, "That link validity isn't available.", "bad_expiry");
      patch.expirySeconds = option.seconds;
      patch.expiresAt = new Date(Date.now() + option.seconds * 1000);
    }
    if ("maxDownloads" in body) {
      const option = downloadById(asString(body.maxDownloads, 16));
      if (!option) throw new HttpError(400, "That download limit isn't available.", "bad_limit");
      if (option.value !== null && option.value <= transfer.downloadCount) {
        throw new HttpError(
          400,
          `This transfer was already downloaded ${transfer.downloadCount} time${transfer.downloadCount === 1 ? "" : "s"}. Pick a higher limit.`,
          "bad_limit",
        );
      }
      patch.maxDownloads = option.value;
    }

    const [updated] = await db.update(transfers).set(patch).where(eq(transfers.id, transfer.id)).returning();
    const files = await getFilesFor(updated.id);
    return ok({ transfer: toOwnerView(updated, files) });
  });
}

export async function DELETE(req: Request, { params }: Ctx) {
  return guard(async () => {
    const { id } = await params;
    const transfer = await loadOwned(req, id);
    await deleteTransfer(transfer);
    return ok({ deleted: true });
  });
}
