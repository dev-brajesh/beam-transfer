import { KEY_TTL_SECONDS, LIMITS, MAX_FILE_NAME_LENGTH, MAX_MESSAGE_LENGTH, MAX_TEXT_LENGTH, downloadById, expiryById } from "./config";
import { HttpError } from "./http";

export interface FileMetaInput {
  name: string;
  size: number;
  mimeType: string;
}

export interface TransferCreateInput {
  type: "key" | "link";
  files: FileMetaInput[];
  message: string | null;
  expirySeconds: number;
  maxDownloads: number | null;
}

export function normalizeKey(value: string): string {
  return value.replace(/\D/g, "");
}

export function asString(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseFileList(value: unknown): FileMetaInput[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new HttpError(400, "Add at least one file to send.", "no_files");
  }
  return value.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw new HttpError(400, `File #${index + 1} has invalid metadata.`, "bad_file");
    }
    const raw = item as Record<string, unknown>;
    const name = asString(raw.name, MAX_FILE_NAME_LENGTH);
    const size = Number(raw.size);
    const mimeType = asString(raw.mimeType, 120) || "application/octet-stream";
    if (!name) throw new HttpError(400, `File #${index + 1} is missing a name.`, "bad_file");
    if (!Number.isSafeInteger(size) || size < 0) {
      throw new HttpError(400, `File "${name}" has an invalid size.`, "bad_file");
    }
    return { name: name.replace(/[\\/]/g, "_"), size, mimeType };
  });
}

export function parseTransferCreate(body: Record<string, unknown>): TransferCreateInput {
  const type = body.type === "link" ? "link" : body.type === "key" ? "key" : null;
  if (!type) throw new HttpError(400, "Choose how to send: with a code or with a link.", "bad_type");

  const files = parseFileList(body.files);

  if (files.length > LIMITS.maxFiles) {
    throw new HttpError(400, `Up to ${LIMITS.maxFiles} files per transfer.`, "too_many_files");
  }
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > LIMITS.maxTransferBytes) {
    throw new HttpError(
      400,
      `Transfers can be up to ${Math.round(LIMITS.maxTransferBytes / 1024 ** 3)} GB in total. This one is larger.`,
      "too_large",
    );
  }

  const message = asString(body.message, MAX_MESSAGE_LENGTH) || null;

  let expirySeconds = KEY_TTL_SECONDS;
  let maxDownloads: number | null = null;

  if (type === "link") {
    const expiry = expiryById(asString(body.expiry, 16)) ?? expiryById("48h");
    expirySeconds = expiry?.seconds ?? KEY_TTL_SECONDS;

    const download = downloadById(asString(body.maxDownloads, 16)) ?? downloadById("unlimited");
    maxDownloads = download?.value ?? null;
  }

  return { type, files, message, expirySeconds, maxDownloads };
}

/** Validates the text of a "Send Link / Message" transfer: a message, a link, or both. */
export function parseTextContent(value: unknown): string {
  if (typeof value !== "string") throw new HttpError(400, "Type a message or paste a link first.", "empty_text");
  const content = value.replace(/\u0000/g, "").trim();
  if (!content) throw new HttpError(400, "Type a message or paste a link first.", "empty_text");
  if (content.length > MAX_TEXT_LENGTH) {
    throw new HttpError(400, `Messages can be up to ${MAX_TEXT_LENGTH} characters long.`, "text_too_long");
  }
  return content;
}
