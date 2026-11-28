import { randomBytes, randomInt, randomUUID } from "crypto";
import { and, desc, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { transferFiles, transfers, type FileRow, type TransferRow } from "@/db/schema";
import { KEY_TTL_SECONDS } from "./config";
import { HttpError, isUuid } from "./http";
import { deleteTransferDir, diskFileSize, partName, partSize } from "./storage";

export type TransferStatus = "uploading" | "active" | "expired" | "deleted";

export interface PublicFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
}

export interface PublicTransfer {
  id: string;
  type: "key" | "link";
  key: string | null;
  /** "file" = files (metadata in `files`), "text" = a message or link in `content`. */
  payloadType: "file" | "text";
  /** The message or link. Only present for live text transfers. */
  content: string | null;
  status: TransferStatus;
  statusReason: string | null;
  message: string | null;
  expiresAt: string;
  expirySeconds: number;
  downloadCount: number;
  maxDownloads: number | null;
  totalSize: number;
  fileCount: number;
  files: PublicFile[];
  /** Server timestamp so browsers with drifting clocks can align their countdowns. */
  serverNow: string;
}

export interface OwnerTransfer extends PublicTransfer {
  token: string;
  createdAt: string;
}

export function toPublicView(t: TransferRow, files: FileRow[]): PublicTransfer {
  return {
    id: t.id,
    type: t.type === "link" ? "link" : "key",
    key: t.type === "key" ? t.key : null,
    payloadType: t.payloadType === "text" ? "text" : "file",
    // A message is only readable while its code is live, like the files of a file transfer.
    content: t.payloadType === "text" && t.status === "active" ? t.content : null,
    status: t.status as TransferStatus,
    statusReason: t.statusReason,
    message: t.message,
    expiresAt: t.expiresAt.toISOString(),
    expirySeconds: t.expirySeconds,
    downloadCount: t.downloadCount,
    maxDownloads: t.maxDownloads,
    totalSize: Number(t.totalSize ?? 0),
    fileCount: files.length || t.fileCount,
    files: files.map((f) => ({ id: f.id, name: f.name, size: Number(f.size), mimeType: f.mimeType })),
    serverNow: new Date().toISOString(),
  };
}

export function toOwnerView(t: TransferRow, files: FileRow[]): OwnerTransfer {
  return {
    ...toPublicView(t, files),
    token: t.token,
    createdAt: t.createdAt.toISOString(),
  };
}

/** Marks an active transfer as expired when its time or download budget ran out. */
export async function refreshTransfer(t: TransferRow): Promise<TransferRow> {
  if (t.status !== "active") return t;
  const now = new Date();
  let reason: "time" | "limit" | null = null;
  if (t.expiresAt.getTime() <= now.getTime()) reason = "time";
  else if (t.maxDownloads !== null && t.downloadCount >= t.maxDownloads) reason = "limit";
  if (!reason) return t;
  await db
    .update(transfers)
    .set({
      status: "expired",
      statusReason: reason,
      updatedAt: now,
      // An expired message is deleted straight away, like the files of a file transfer.
      ...(t.payloadType === "text" ? { content: null } : {}),
    })
    .where(eq(transfers.id, t.id));
  // A download limit is only reached *because* a download just started, so the files
  // must stay on disk while that download streams. The cleanup sweep removes them later.
  if (reason === "time") await deleteTransferDir(t.id).catch(() => undefined);
  return { ...t, status: "expired", statusReason: reason };
}

export async function getTransferById(id: string): Promise<TransferRow | null> {
  if (!isUuid(id)) return null;
  const rows = await db.select().from(transfers).where(eq(transfers.id, id)).limit(1);
  return rows[0] ? refreshTransfer(rows[0]) : null;
}

export async function getTransferByToken(token: string): Promise<TransferRow | null> {
  if (!token || token.length < 10) return null;
  const rows = await db
    .select()
    .from(transfers)
    .where(and(eq(transfers.token, token), eq(transfers.type, "link")))
    .limit(1);
  return rows[0] ? refreshTransfer(rows[0]) : null;
}

export async function getActiveTransferByKey(key: string): Promise<TransferRow | null> {
  if (!/^\d{6}$/.test(key)) return null;
  const rows = await db
    .select()
    .from(transfers)
    .where(
      and(
        eq(transfers.type, "key"),
        eq(transfers.key, key),
        eq(transfers.status, "active"),
        gt(transfers.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return rows[0] ? refreshTransfer(rows[0]) : null;
}

export async function getFilesFor(transferId: string): Promise<FileRow[]> {
  return db
    .select()
    .from(transferFiles)
    .where(eq(transferFiles.transferId, transferId))
    .orderBy(transferFiles.order);
}

export function generateToken(): string {
  return randomBytes(18).toString("base64url");
}

export async function generateUniqueKey(): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const key = String(randomInt(100000, 1000000));
    const clash = await db
      .select({ id: transfers.id })
      .from(transfers)
      .where(and(eq(transfers.type, "key"), eq(transfers.key, key), eq(transfers.status, "active")))
      .limit(1);
    if (clash.length === 0) return key;
  }
  throw new HttpError(503, "We couldn't allocate a code just now. Please try again.", "code_exhausted");
}

export interface DeclaredFile {
  name: string;
  size: number;
  mimeType: string;
}

/** Creates the transfer and its file manifest together, before any bytes arrive. */
export async function createTransfer(input: {
  type: "key" | "link";
  deviceKey: string;
  message: string | null;
  expirySeconds: number;
  maxDownloads: number | null;
  files: DeclaredFile[];
}): Promise<TransferRow> {
  const now = new Date();
  const row: TransferRow = {
    id: randomUUID(),
    type: input.type,
    payloadType: "file",
    content: null,
    key: null,
    token: generateToken(),
    status: "uploading",
    statusReason: null,
    deviceKey: input.deviceKey,
    message: input.message,
    expirySeconds: input.expirySeconds,
    expiresAt: new Date(now.getTime() + input.expirySeconds * 1000),
    maxDownloads: input.maxDownloads,
    downloadCount: 0,
    totalSize: input.files.reduce((sum, file) => sum + file.size, 0),
    fileCount: input.files.length,
    createdAt: now,
    updatedAt: now,
  };

  // One atomic round trip. A multi-statement transaction needs a held
  // connection, which serverless functions and the libSQL HTTP transport
  // don't guarantee.
  await db.batch([
    db.insert(transfers).values(row),
    db.insert(transferFiles).values(
      input.files.map((file, index) => ({
        id: randomUUID(),
        transferId: row.id,
        name: file.name,
        size: file.size,
        mimeType: file.mimeType,
        diskName: partName(index),
        order: index,
      })),
    ),
  ]);
  return row;
}

/**
 * A "Send Link / Message" transfer: a short text with a 6-digit code. There is
 * nothing to upload, so it is live the moment it is created and stays readable
 * for ten minutes, whether or not the sender keeps their tab open.
 */
export async function createTextTransfer(input: { deviceKey: string; content: string }): Promise<TransferRow> {
  const now = new Date();
  const [row] = await db
    .insert(transfers)
    .values({
      type: "key",
      payloadType: "text",
      content: input.content,
      key: await generateUniqueKey(),
      token: generateToken(),
      status: "active",
      deviceKey: input.deviceKey,
      expirySeconds: KEY_TTL_SECONDS,
      expiresAt: new Date(now.getTime() + KEY_TTL_SECONDS * 1000),
      totalSize: 0,
      fileCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return row;
}

/** How many bytes of each file have reached the disk. Lets a paused upload resume. */
export async function uploadProgress(t: TransferRow): Promise<{
  received: number[];
  files: { index: number; name: string; size: number; received: number }[];
}> {
  const files = await getFilesFor(t.id);
  const sizes = await Promise.all(files.map((file) => partSize(t.id, file.order)));
  return {
    received: sizes,
    files: files.map((file, i) => ({ index: file.order, name: file.name, size: Number(file.size), received: sizes[i] })),
  };
}

export async function touchTransfer(id: string): Promise<void> {
  await db.update(transfers).set({ updatedAt: new Date() }).where(eq(transfers.id, id));
}

/** Finalises an upload: every declared file must be complete on disk. Then the code is minted. */
export async function completeTransfer(t: TransferRow): Promise<TransferRow> {
  if (t.status === "active") return t;
  if (t.status !== "uploading") throw new HttpError(409, "This transfer can no longer be activated.", "conflict");

  const files = await getFilesFor(t.id);
  if (files.length === 0 || files.length !== t.fileCount) {
    throw new HttpError(400, "No files were uploaded.", "no_files");
  }
  for (const file of files) {
    const onDisk = await diskFileSize(t.id, file.diskName);
    if (onDisk !== Number(file.size)) {
      throw new HttpError(
        400,
        `"${file.name}" hasn't finished uploading. Wait until the progress reaches 100%, then try again.`,
        "incomplete",
      );
    }
  }

  const total = files.reduce((sum, file) => sum + Number(file.size), 0);
  const expiresAt = new Date(Date.now() + (t.type === "key" ? KEY_TTL_SECONDS : t.expirySeconds) * 1000);
  const key = t.type === "key" ? await generateUniqueKey() : null;
  const [updated] = await db
    .update(transfers)
    .set({
      status: "active",
      key,
      expiresAt,
      totalSize: total,
      fileCount: files.length,
      updatedAt: new Date(),
    })
    .where(eq(transfers.id, t.id))
    .returning();
  return updated;
}

export async function registerDownload(t: TransferRow): Promise<TransferRow> {
  const [updated] = await db
    .update(transfers)
    .set({ downloadCount: t.downloadCount + 1, updatedAt: new Date() })
    .where(eq(transfers.id, t.id))
    .returning();
  return refreshTransfer(updated);
}

export async function deleteTransfer(t: TransferRow): Promise<void> {
  await deleteTransferDir(t.id).catch(() => undefined);
  await db
    .update(transfers)
    .set({ status: "deleted", statusReason: "manual", updatedAt: new Date() })
    .where(eq(transfers.id, t.id));
}

/** The secret token always proves ownership; the device cookie is a convenience. */
export function isOwner(t: TransferRow, ctx: { deviceKey: string | null; token?: string | null }): boolean {
  if (ctx.token && ctx.token === t.token) return true;
  if (ctx.deviceKey && t.deviceKey === ctx.deviceKey) return true;
  return false;
}

export async function listTransfersWithFiles(deviceKey: string | null) {
  if (!deviceKey) return [];
  const rows = await db
    .select()
    .from(transfers)
    .where(and(eq(transfers.deviceKey, deviceKey), ne(transfers.status, "uploading")))
    .orderBy(desc(transfers.createdAt))
    .limit(100);

  const refreshed: TransferRow[] = [];
  for (const row of rows) refreshed.push(await refreshTransfer(row));

  const ids = refreshed.map((row) => row.id);
  const files = ids.length
    ? await db
        .select()
        .from(transferFiles)
        .where(inArray(transferFiles.transferId, ids))
        .orderBy(transferFiles.order)
    : [];
  const byId = new Map<string, FileRow[]>();
  for (const file of files) {
    const list = byId.get(file.transferId) ?? [];
    list.push(file);
    byId.set(file.transferId, list);
  }
  return refreshed.map((t) => ({ transfer: t, files: byId.get(t.id) ?? [] }));
}

let lastCleanupAt = 0;

/** Opportunistic garbage collection for abandoned uploads and old rows. */
export async function cleanupStale(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastCleanupAt < 10 * 60 * 1000) return;
  lastCleanupAt = now;
  try {
    // An upload with no chunk activity for six hours is abandoned.
    const abandonedBefore = new Date(now - 6 * 3600 * 1000);
    const stale = await db
      .select({ id: transfers.id })
      .from(transfers)
      .where(and(eq(transfers.status, "uploading"), lt(transfers.updatedAt, abandonedBefore)))
      .limit(50);
    for (const row of stale) {
      await deleteTransferDir(row.id).catch(() => undefined);
    }
    if (stale.length) {
      await db.delete(transfers).where(
        inArray(
          transfers.id,
          stale.map((s) => s.id),
        ),
      );
    }
    // Files of transfers that hit their download limit go once any in-flight download has
    // had half an hour to finish streaming.
    const settledBefore = new Date(now - 30 * 60 * 1000);
    const settled = await db
      .select({ id: transfers.id })
      .from(transfers)
      .where(and(eq(transfers.status, "expired"), eq(transfers.statusReason, "limit"), lt(transfers.updatedAt, settledBefore)))
      .limit(50);
    for (const row of settled) {
      await deleteTransferDir(row.id).catch(() => undefined);
    }
    const weekAgo = new Date(now - 7 * 86400 * 1000);
    await db.delete(transfers).where(and(inArray(transfers.status, ["expired", "deleted"]), lt(transfers.updatedAt, weekAgo)));
  } catch (err) {
    console.error("[cleanup] failed", err);
  }
}
