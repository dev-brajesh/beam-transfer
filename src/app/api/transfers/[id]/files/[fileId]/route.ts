import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { transferFiles } from "@/db/schema";
import { fileResponse } from "@/lib/download";
import { guard, htmlMessage } from "@/lib/http";
import { getTransferById, registerDownload } from "@/lib/transfers";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; fileId: string }> };

/**
 * True when a request begins a new download. A browser resuming a paused
 * download asks for "bytes=N-" with N > 0; those continuation requests must
 * not burn another unit of a limited-download link.
 */
function startsDownload(rangeHeader: string | null): boolean {
  if (!rangeHeader) return true;
  return /^bytes=0-/i.test(rangeHeader.trim());
}

/** Download one file from a live transfer. Supports HTTP Range so browsers can pause and resume. */
export async function GET(req: Request, { params }: Ctx) {
  return guard(async () => {
    const { id, fileId } = await params;
    const transfer = await getTransferById(id);
    if (!transfer || transfer.status !== "active") {
      return htmlMessage(
        410,
        "This transfer has expired",
        "Codes work for 10 minutes and links for their chosen period. Files are deleted automatically afterwards, so ask the sender for a new code or link.",
      );
    }
    const [file] = await db
      .select()
      .from(transferFiles)
      .where(and(eq(transferFiles.id, fileId), eq(transferFiles.transferId, transfer.id)))
      .limit(1);
    if (!file) return htmlMessage(404, "File not found", "This file isn't part of the transfer.");

    const rangeHeader = req.headers.get("range");
    // Open the stream first, then count: counting may be what pushes the
    // transfer over its download limit.
    const response = await fileResponse(transfer.id, { name: file.name, mimeType: file.mimeType, diskName: file.diskName }, rangeHeader);
    if (startsDownload(rangeHeader)) void registerDownload(transfer).catch(() => undefined);
    return response;
  });
}
