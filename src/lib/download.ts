import { contentDisposition, htmlMessage } from "./http";
import { diskFileSize, nodeToWeb, openFileStream, type ByteRange } from "./storage";

const SAFE_MIME = /^[\w.+-]+\/[\w.+-]+$/;

export interface DownloadableFile {
  name: string;
  mimeType: string;
  diskName: string;
}

/**
 * Parses a single-range "bytes=" request header. Returns null when the header
 * is absent or can't be satisfied, in which case we simply send the whole file
 * (allowed by RFC 9110). Range support is what lets browsers pause and resume.
 */
export function parseRange(header: string | null | undefined, size: number): ByteRange | null {
  if (!header || size <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === "" && rawEnd === "") return null;

  if (rawStart === "") {
    // "bytes=-500" → the last 500 bytes
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = Number(rawStart);
  if (!Number.isFinite(start) || start < 0 || start >= size) return null;
  const end = rawEnd === "" ? size - 1 : Math.min(Number(rawEnd), size - 1);
  if (!Number.isFinite(end) || end < start) return null;
  return { start, end };
}

/** Streams one stored file as a download, honouring HTTP Range requests. */
export async function fileResponse(
  transferId: string,
  file: DownloadableFile,
  rangeHeader: string | null | undefined,
): Promise<Response> {
  const size = await diskFileSize(transferId, file.diskName);
  if (size === null) {
    return htmlMessage(410, "File unavailable", "This file is no longer stored on the server. Ask the sender to send it again.");
  }

  const range = parseRange(rangeHeader, size);
  const { stream } = await openFileStream(transferId, file.diskName, range ?? undefined);

  const headers: Record<string, string> = {
    "Cache-Control": "no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
    "Accept-Ranges": "bytes",
    "Content-Type": SAFE_MIME.test(file.mimeType) ? file.mimeType : "application/octet-stream",
    "Content-Disposition": contentDisposition("attachment", file.name),
  };

  if (range) {
    return new Response(nodeToWeb(stream), {
      status: 206,
      headers: {
        ...headers,
        "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
        "Content-Length": String(range.end - range.start + 1),
      },
    });
  }

  return new Response(nodeToWeb(stream), {
    headers: { ...headers, "Content-Length": String(size) },
  });
}
