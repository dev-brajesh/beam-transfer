/**
 * Wire protocol for direct, device-to-device transfers.
 *
 * Pure logic with no dependency on PeerJS or the DOM, so both sides talk
 * through a tiny `Transport` interface and the whole protocol can be
 * exercised in Node against an in-memory channel.
 *
 * Control messages are JSON strings. File data is sent as raw ArrayBuffers in
 * fixed-size chunks; the channel is reliable and ordered, so the receiver
 * simply counts bytes against the sizes announced in "meta".
 */

export const P2P_PROTOCOL = "beam-p2p/1";
/** Small enough for every browser's data channel (Safari included). */
export const P2P_CHUNK_SIZE = 64 * 1024;
/** Never hand more than this to the network stack before letting it drain. */
export const P2P_HIGH_WATER = 1024 * 1024;
export const P2P_READY_TIMEOUT_MS = 20_000;
export const P2P_IDLE_TIMEOUT_MS = 45_000;
/** How often the receiver reports its progress back to the sender. */
const ACK_INTERVAL_MS = 400;
/** Upper bound on progress callbacks per second (keeps React renders cheap). */
const EMIT_INTERVAL_MS = 120;

export class TransferError extends Error {
  code: string;

  constructor(message: string, code = "transfer_error") {
    super(message);
    this.name = "TransferError";
    this.code = code;
  }
}

export interface FileMeta {
  id: string;
  name: string;
  size: number;
  type: string;
}

export interface TransferMeta {
  message: string | null;
  total: number;
  files: FileMeta[];
}

export interface ReceivedFile extends FileMeta {
  blob: Blob;
}

export interface Transport {
  send(data: string | ArrayBuffer): void;
  readonly bufferedAmount: number;
  readonly open: boolean;
  onData(handler: (data: unknown) => void): () => void;
  onClose(handler: (reason?: unknown) => void): () => void;
  close(): void;
}

/** A `File` satisfies this; the interface keeps the engine free of DOM types. */
export interface OutgoingFile {
  id: string;
  name: string;
  size: number;
  type: string;
  slice(start: number, end: number): Blob;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function parseControl(data: unknown): Record<string, unknown> | null {
  if (typeof data !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(data);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function toFileMeta(file: OutgoingFile): FileMeta {
  return { id: file.id, name: file.name, size: file.size, type: file.type };
}

/** Never trust a name sent by someone else: strip path separators and control characters. */
export function parseFileMeta(value: unknown): FileMeta | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const size = Number(raw.size);
  if (typeof raw.id !== "string" || !Number.isSafeInteger(size) || size < 0) return null;
  const name =
    typeof raw.name === "string"
      ? raw.name.replace(/[\\/]/g, "_").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 255)
      : "";
  return {
    id: raw.id.slice(0, 64),
    name: name || "file",
    size,
    type: typeof raw.type === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(raw.type) ? raw.type.slice(0, 120) : "application/octet-stream",
  };
}

function ensureOpen(t: Transport): void {
  if (!t.open) throw new TransferError("The connection to the other device was lost.", "closed");
}

/** Waits until the network stack has drained enough to accept more data. Polling works in every browser. */
async function drain(t: Transport): Promise<void> {
  while (t.open && t.bufferedAmount > P2P_HIGH_WATER) await sleep(15);
  ensureOpen(t);
}

/** Resolves with the next control message that `accept` approves; rejects on close or timeout. */
function waitForControl(
  t: Transport,
  accept: (message: Record<string, unknown>) => boolean,
  onOther: (message: Record<string, unknown>) => void,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let offData: () => void = () => {};
    let offClose: () => void = () => {};
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      offData();
      offClose();
    };
    offData = t.onData((data) => {
      const message = parseControl(data);
      if (!message) return;
      if (message.type === "error") {
        cleanup();
        reject(new TransferError(typeof message.message === "string" ? message.message : "The other device reported a problem.", "remote_error"));
        return;
      }
      if (accept(message)) {
        cleanup();
        resolve(message);
        return;
      }
      onOther(message);
    });
    offClose = t.onClose((reason) => {
      cleanup();
      reject(new TransferError(typeof reason === "string" ? reason : "The connection to the other device was lost.", "closed"));
    });
    timer = setTimeout(() => {
      cleanup();
      reject(new TransferError("The other device stopped responding.", "timeout"));
    }, timeoutMs);
  });
}

export interface SenderHooks {
  /** The receiver is connected and ready for file data. */
  onReady?: () => void;
  /** `sent` = handed to the connection, `delivered` = confirmed received by the other device. */
  onProgress?: (sent: number, delivered: number, total: number) => void;
}

/**
 * Sends files in order and resolves only once the other device confirms that
 * every byte arrived. To cancel, close the transport.
 */
export async function sendFiles(
  t: Transport,
  files: OutgoingFile[],
  message: string | null,
  hooks: SenderHooks = {},
): Promise<void> {
  const total = files.reduce((sum, file) => sum + file.size, 0);
  ensureOpen(t);

  t.send(JSON.stringify({ v: P2P_PROTOCOL, type: "meta", message, total, files: files.map(toFileMeta) }));
  await waitForControl(t, (m) => m.type === "ready", () => undefined, P2P_READY_TIMEOUT_MS);
  hooks.onReady?.();

  let sent = 0;
  let delivered = 0;
  let lastEmit = 0;
  const emit = (force = false) => {
    const timestamp = Date.now();
    if (!force && timestamp - lastEmit < EMIT_INTERVAL_MS) return;
    lastEmit = timestamp;
    hooks.onProgress?.(sent, delivered, total);
  };
  emit(true);

  for (const file of files) {
    for (let offset = 0; offset < file.size; ) {
      ensureOpen(t);
      await drain(t);
      const end = Math.min(offset + P2P_CHUNK_SIZE, file.size);
      const buffer = await file.slice(offset, end).arrayBuffer();
      ensureOpen(t);
      t.send(buffer);
      offset = end;
      sent += buffer.byteLength;
      emit();
    }
  }

  ensureOpen(t);
  t.send(JSON.stringify({ v: P2P_PROTOCOL, type: "done", total }));

  // Bytes can still be in flight: wait until the receiver confirms everything arrived.
  for (;;) {
    const message = await waitForControl(t, (m) => m.type === "progress" || m.type === "complete", () => undefined, P2P_IDLE_TIMEOUT_MS);
    const confirmed = Number(message.bytes);
    if (Number.isFinite(confirmed)) delivered = Math.max(delivered, Math.min(total, confirmed));
    emit();
    if (message.type === "complete") {
      hooks.onProgress?.(total, total, total);
      return;
    }
  }
}

export interface ReceiverHooks {
  onMeta?: (meta: TransferMeta) => void;
  onProgress?: (received: number, total: number, fileIndex: number, fileReceived: number) => void;
  onFile?: (file: ReceivedFile, index: number) => void;
  onComplete?: (files: ReceivedFile[]) => void;
  onError?: (error: TransferError) => void;
}

export interface ReceiverHandle {
  dispose(): void;
}

/** Listens on an open transport and reassembles incoming files. */
export function receiveFiles(t: Transport, hooks: ReceiverHooks = {}): ReceiverHandle {
  let meta: TransferMeta | null = null;
  let index = 0;
  let fileReceived = 0;
  let received = 0;
  let parts: ArrayBuffer[] = [];
  const files: ReceivedFile[] = [];
  let lastAck = 0;
  let lastEmit = 0;
  let done = false;
  let queue: Promise<void> = Promise.resolve();

  let offData: () => void = () => {};
  let offClose: () => void = () => {};

  const fail = (message: string, code = "protocol"): void => {
    if (done) return;
    done = true;
    try {
      t.send(JSON.stringify({ v: P2P_PROTOCOL, type: "error", message }));
    } catch {
      // The channel is already gone.
    }
    offData();
    offClose();
    hooks.onError?.(new TransferError(message, code));
  };

  /** An empty file carries no chunks, so it completes the moment it becomes the current file. */
  function completeEmptyFiles(): void {
    if (!meta) return;
    while (index < meta.files.length && meta.files[index].size === 0) {
      const current = meta.files[index];
      const file: ReceivedFile = { ...current, blob: new Blob([], { type: current.type }) };
      files.push(file);
      hooks.onFile?.(file, index);
      index += 1;
    }
  }

  const progress = (force = false): void => {
    if (!meta) return;
    const timestamp = Date.now();
    if (!force && timestamp - lastEmit < EMIT_INTERVAL_MS) return;
    lastEmit = timestamp;
    hooks.onProgress?.(received, meta.total, index, fileReceived);
  };

  const ack = (force = false): void => {
    const timestamp = Date.now();
    if (!force && timestamp - lastAck < ACK_INTERVAL_MS) return;
    lastAck = timestamp;
    try {
      t.send(JSON.stringify({ v: P2P_PROTOCOL, type: "progress", bytes: received }));
    } catch {
      // Ignore: the sender has its own timeout.
    }
  };

  const handleBinary = async (data: Blob | ArrayBuffer | ArrayBufferView): Promise<void> => {
    if (done) return;
    if (!meta) throw new Error("data before meta");
    const current = meta.files[index];
    const buffer =
      data instanceof Blob
        ? await data.arrayBuffer()
        : data instanceof ArrayBuffer
          ? data
          : (new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice().buffer as ArrayBuffer);
    if (!current || fileReceived + buffer.byteLength > current.size) throw new Error("unexpected data");
    parts.push(buffer);
    fileReceived += buffer.byteLength;
    received += buffer.byteLength;

    if (fileReceived === current.size) {
      const file: ReceivedFile = { ...current, blob: new Blob(parts, { type: current.type }) };
      files.push(file);
      parts = [];
      hooks.onFile?.(file, index);
      index += 1;
      fileReceived = 0;
      completeEmptyFiles();
    }
    progress();
    ack();
  };

  const finish = (): void => {
    if (done) return;
    if (!meta || index !== meta.files.length || received !== meta.total) {
      fail("The transfer ended before every file arrived.", "incomplete");
      return;
    }
    done = true;
    try {
      t.send(JSON.stringify({ v: P2P_PROTOCOL, type: "complete" }));
    } catch {
      // The sender will time out on its own.
    }
    offData();
    offClose();
    progress(true);
    hooks.onComplete?.(files);
  };

  const handleControl = (text: string): void => {
    const message = parseControl(text);
    if (!message) return;

    if (message.type === "meta") {
      if (meta) {
        fail("The sender started a second transfer.", "protocol");
        return;
      }
      if (message.v !== P2P_PROTOCOL) {
        fail("The sender is running a different version of this website. Reload both pages.", "version");
        return;
      }
      const list = Array.isArray(message.files)
        ? message.files.map(parseFileMeta).filter((item): item is FileMeta => item !== null)
        : [];
      if (list.length === 0) {
        fail("The sender has no files to send.", "protocol");
        return;
      }
      meta = {
        message: typeof message.message === "string" ? message.message.slice(0, 200) : null,
        total: list.reduce((sum, item) => sum + item.size, 0),
        files: list,
      };
      hooks.onMeta?.(meta);
      completeEmptyFiles();
      try {
        t.send(JSON.stringify({ v: P2P_PROTOCOL, type: "ready" }));
      } catch {
        fail("The connection to the sender was lost.", "closed");
      }
      return;
    }

    if (message.type === "done") {
      // The last chunk may still be converting; verify once the queue is empty.
      queue = queue.then(finish, finish);
    }
  };

  offData = t.onData((data) => {
    if (done) return;
    if (typeof data === "string") {
      handleControl(data);
      return;
    }
    if (data instanceof Blob || data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
      // Blobs convert asynchronously; a queue keeps chunks in arrival order.
      const step = queue.then(
        () => handleBinary(data),
        () => handleBinary(data),
      );
      step.catch(() => fail("The file data arrived damaged or out of order.", "protocol"));
      queue = step;
    }
  });
  offClose = t.onClose((reason) => {
    if (!done) fail(typeof reason === "string" ? reason : "The connection to the sender was lost.", "closed");
  });

  return {
    dispose() {
      done = true;
      offData();
      offClose();
    },
  };
}
