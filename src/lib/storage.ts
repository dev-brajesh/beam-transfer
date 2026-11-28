import { createReadStream, createWriteStream } from "fs";
import { mkdir, open, rm, stat } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";

export const STORAGE_DIR =
  process.env.STORAGE_DIR && process.env.STORAGE_DIR.trim()
    ? path.resolve(process.env.STORAGE_DIR.trim())
    : path.join(process.cwd(), ".data", "uploads");

export interface ByteRange {
  start: number;
  end: number;
}

export function transferDir(transferId: string): string {
  return path.join(STORAGE_DIR, transferId);
}

/** Deterministic on-disk name for a file slot, so chunks can be appended across requests. */
export function partName(index: number): string {
  return `part-${String(index).padStart(5, "0")}.bin`;
}

export function safeDiskPath(transferId: string, diskName: string): string {
  // Guard against path traversal via crafted names.
  if (!diskName || diskName.startsWith(".") || /[\\/]/.test(diskName) || diskName.includes("..")) {
    throw new Error("Invalid stored file name");
  }
  return path.join(transferDir(transferId), diskName);
}

export async function ensureTransferDir(transferId: string): Promise<string> {
  const dir = transferDir(transferId);
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function deleteTransferDir(transferId: string): Promise<void> {
  await rm(transferDir(transferId), { recursive: true, force: true });
}

async function truncateTo(target: string, size: number): Promise<void> {
  try {
    const handle = await open(target, "r+");
    try {
      await handle.truncate(size);
    } finally {
      await handle.close();
    }
  } catch {
    // The file may not exist yet; nothing to roll back.
  }
}

/** Bytes of a stored file on disk, or null when it doesn't exist yet. */
export async function diskFileSize(transferId: string, diskName: string): Promise<number | null> {
  try {
    return (await stat(safeDiskPath(transferId, diskName))).size;
  } catch {
    return null;
  }
}

export async function partSize(transferId: string, index: number): Promise<number> {
  return (await diskFileSize(transferId, partName(index))) ?? 0;
}

/**
 * Appends one request body to a file. Memory stays flat regardless of file
 * size. If the connection drops mid-chunk, the partial bytes are rolled back
 * so the file always ends on a chunk boundary and the client can resume.
 */
export async function appendChunk(
  transferId: string,
  diskName: string,
  body: ReadableStream<Uint8Array> | null,
  expectedBytes: number | null,
): Promise<{ ok: boolean; size: number }> {
  await ensureTransferDir(transferId);
  const target = safeDiskPath(transferId, diskName);
  const before = (await diskFileSize(transferId, diskName)) ?? 0;

  const source = body
    ? Readable.fromWeb(body as unknown as import("stream/web").ReadableStream<Uint8Array>)
    : Readable.from([]);

  try {
    await pipeline(source, createWriteStream(target, { flags: "a" }));
  } catch (err) {
    await truncateTo(target, before);
    throw err;
  }

  const after = (await diskFileSize(transferId, diskName)) ?? before;
  if (expectedBytes !== null && after - before !== expectedBytes) {
    await truncateTo(target, before);
    return { ok: false, size: before };
  }
  return { ok: true, size: after };
}

export async function openFileStream(transferId: string, diskName: string, range?: ByteRange) {
  const target = safeDiskPath(transferId, diskName);
  const info = await stat(target);
  return {
    stream: createReadStream(target, range ? { start: range.start, end: range.end } : undefined),
    size: info.size,
  };
}

export function nodeToWeb(stream: NodeJS.ReadableStream): ReadableStream<Uint8Array> {
  return Readable.toWeb(stream as Readable) as ReadableStream<Uint8Array>;
}
