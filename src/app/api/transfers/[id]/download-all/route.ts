import { fileResponse } from "@/lib/download";
import { contentDisposition, guard, htmlMessage } from "@/lib/http";
import { nodeToWeb, safeDiskPath } from "@/lib/storage";
import { getFilesFor, getTransferById, registerDownload } from "@/lib/transfers";
import { createZipStream, fitsInClassicZip } from "@/lib/zip";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Streams a single file, or a ZIP built on the fly when the transfer holds several files. */
export async function GET(req: Request, { params }: Ctx) {
  return guard(async () => {
    const { id } = await params;
    const transfer = await getTransferById(id);
    if (!transfer || transfer.status !== "active") {
      return htmlMessage(
        410,
        "This transfer has expired",
        "Codes work for 10 minutes and links for their chosen period. Files are deleted automatically afterwards, so ask the sender for a new code or link.",
      );
    }
    const files = await getFilesFor(transfer.id);
    if (files.length === 0) return htmlMessage(404, "No files here", "Nothing is stored for this transfer.");

    const rangeHeader = req.headers.get("range");
    const startsDownload = !rangeHeader || /^bytes=0-/i.test(rangeHeader.trim());

    if (files.length === 1) {
      const file = files[0];
      const response = await fileResponse(
        transfer.id,
        { name: file.name, mimeType: file.mimeType, diskName: file.diskName },
        rangeHeader,
      );
      if (startsDownload) void registerDownload(transfer).catch(() => undefined);
      return response;
    }

    // The ZIP reads files lazily while streaming, so count the download up front.
    if (startsDownload) void registerDownload(transfer).catch(() => undefined);

    const entries = files.map((file, index) => {
      const duplicates = files.slice(0, index).filter((other) => other.name === file.name).length;
      return {
        name: duplicates === 0 ? file.name : `${duplicates} - ${file.name}`,
        path: safeDiskPath(transfer.id, file.diskName),
        size: Number(file.size),
      };
    });
    if (!fitsInClassicZip(entries)) {
      return htmlMessage(413, "Too large for one ZIP", "Download the files one by one instead.");
    }

    const label = transfer.type === "key" && transfer.key ? `beam-${transfer.key}` : "beam-files";
    return new Response(nodeToWeb(createZipStream(entries)), {
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition("attachment", `${label}.zip`),
      },
    });
  });
}
