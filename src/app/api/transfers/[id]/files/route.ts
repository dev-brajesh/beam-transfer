import { MAX_CHUNK_BYTES } from "@/lib/config";
import { HttpError, guard, ok } from "@/lib/http";
import { appendChunk, partSize } from "@/lib/storage";
import { getFilesFor, getTransferById, touchTransfer, uploadProgress } from "@/lib/transfers";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Chunked upload endpoint for link transfers.
 *
 * POST  streams one chunk of one file. The body is never parsed or buffered,
 *      so memory stays flat for multi-GB files.
 * GET   reports how many bytes of each file are already stored, so a paused
 *      upload can resume exactly where it stopped.
 *
 * Metadata may arrive in `x-*` headers or in the query string (`token`,
 * `index`, `offset`); the client uses the query string because some proxies
 * drop custom request headers. Every error carries `received` (bytes the
 * server holds for that file) so the client can re-align its offset.
 */
function chunkError(status: number, code: string, message: string, index: number, received: number): Response {
  return Response.json({ error: { code, message }, index, received }, { status });
}

async function loadContext(req: Request, id: string) {
  const headers = req.headers;
  const query = new URL(req.url).searchParams;
  const pick = (header: string, name: string) => headers.get(header) ?? query.get(name);

  const token = pick("x-transfer-token", "token") ?? "";
  const transfer = await getTransferById(id);
  if (!transfer || !token || token !== transfer.token) {
    throw new HttpError(403, "This upload session is no longer valid. Start a new transfer.", "forbidden");
  }
  const index = Number(pick("x-file-index", "index"));
  if (!Number.isInteger(index) || index < 0 || index >= transfer.fileCount) {
    throw new HttpError(400, "Invalid file position in this transfer.", "bad_index");
  }
  const file = (await getFilesFor(transfer.id)).find((candidate) => candidate.order === index);
  if (!file) throw new HttpError(400, "Unknown file in this transfer.", "bad_index");
  return { pick, transfer, index, file };
}

/** Upload progress, for resuming a paused upload. */
export async function GET(req: Request, { params }: Ctx) {
  return guard(async () => {
    const { id } = await params;
    const { transfer } = await loadContext(req, id);
    return ok(await uploadProgress(transfer));
  });
}

/** Append one chunk to a file. */
export async function POST(req: Request, { params }: Ctx) {
  return guard(async () => {
    const { id } = await params;
    const { pick, transfer, index, file } = await loadContext(req, id);
    const totalSize = Number(file.size);

    if (transfer.status !== "uploading") {
      const stored = await partSize(transfer.id, index);
      if (transfer.status === "active" && stored === totalSize) {
        return ok({ index, received: stored, complete: true });
      }
      return chunkError(409, "finished", "This transfer is already finished. Start a new transfer to send more files.", index, stored);
    }

    const rawLength = req.headers.get("content-length");
    const offset = Number(pick("x-chunk-offset", "offset") ?? "0");
    const chunkBytes = rawLength === null ? null : Number(rawLength);
    if (!Number.isInteger(offset) || offset < 0 || (chunkBytes !== null && (!Number.isFinite(chunkBytes) || chunkBytes < 0))) {
      throw new HttpError(400, "Malformed chunk headers.", "bad_chunk");
    }
    if (chunkBytes !== null && chunkBytes > MAX_CHUNK_BYTES) {
      return chunkError(413, "too_large", "That chunk is larger than the server accepts.", index, await partSize(transfer.id, index));
    }
    if (chunkBytes !== null && offset + chunkBytes > totalSize) {
      throw new HttpError(400, "The chunk is larger than the rest of the file.", "bad_offset");
    }

    const stored = await partSize(transfer.id, index);
    if (offset !== stored) {
      if (offset < stored && chunkBytes !== null && offset + chunkBytes <= stored) {
        // Already stored by an earlier attempt whose response never arrived.
        return ok({ index, received: stored, complete: stored === totalSize });
      }
      return chunkError(409, "resume", `Resume this file from byte ${stored}.`, index, stored);
    }

    let result: { ok: boolean; size: number };
    try {
      result = await appendChunk(transfer.id, file.diskName, req.body, chunkBytes);
    } catch (err) {
      console.error("[upload] chunk interrupted", err);
      return chunkError(400, "interrupted", "The connection dropped while sending this chunk.", index, stored);
    }
    if (!result.ok) {
      return chunkError(400, "short_chunk", "This chunk arrived incomplete.", index, stored);
    }
    if (result.size > totalSize) {
      return chunkError(400, "too_many_bytes", "The server received more bytes than the file's declared size.", index, stored);
    }

    await touchTransfer(transfer.id);
    return ok({ index, received: result.size, complete: result.size === totalSize }, { status: 201 });
  });
}
