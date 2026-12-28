/**
 * Shared, client-safe constants. Keep Node-only APIs out of this module.
 * Beam has a single free plan: everyone gets the same limits.
 */
export const APP_NAME = "Beam";
export const TAGLINE = "Send files anywhere.";
/** Replace this with your own support address before launch. */
export const SUPPORT_EMAIL = "bdeveloper2026+beamtransfer.com";

export const KB = 1024;
export const MB = 1024 ** 2;
export const GB = 1024 ** 3;

/** A 6-digit code works for 10 minutes after the upload finishes. */
export const KEY_TTL_SECONDS = 10 * 60;
export const MAX_MESSAGE_LENGTH = 200;
/** Longest message or link that can be sent with a code ("Send Link / Message"). */
export const MAX_TEXT_LENGTH = 5000;
export const MAX_FILE_NAME_LENGTH = 255;

/** Same limits for everybody. */
export const LIMITS = {
  maxTransferBytes: 10 * GB,
  maxFiles: 1000,
} as const;

export const MAX_TRANSFER_GB = Math.round(LIMITS.maxTransferBytes / GB);

/**
 * Uploads are split into chunks instead of one giant request. Each request
 * stays short, so big files survive proxy body limits, server timeouts and
 * flaky mobile connections, and an interrupted upload resumes where it stopped.
 * The chunk size adapts to the measured connection speed (target: ~6 s per chunk).
 */
export const CHUNK_MIN_BYTES = 64 * KB;
/** First request size: deliberately small so gateways with body limits let it through. */
export const CHUNK_START_BYTES = 512 * KB;
export const CHUNK_MAX_BYTES = 32 * MB;
export const CHUNK_TARGET_SECONDS = 6;
/** Server-side guard for a single chunk request. */
export const MAX_CHUNK_BYTES = 64 * MB;
export const MAX_UPLOAD_RETRIES = 8;

export interface ExpiryOption {
  id: string;
  seconds: number;
  label: string;
}

export const EXPIRY_OPTIONS: ExpiryOption[] = [
  { id: "1h", seconds: 3600, label: "1 hour" },
  { id: "24h", seconds: 86400, label: "24 hours" },
  { id: "48h", seconds: 172800, label: "2 days" },
  { id: "7d", seconds: 604800, label: "7 days" },
];

export const DEFAULT_EXPIRY_ID = "48h";

export interface DownloadOption {
  id: string;
  value: number | null;
  label: string;
}

export const DOWNLOAD_OPTIONS: DownloadOption[] = [
  { id: "unlimited", value: null, label: "Unlimited" },
  { id: "1", value: 1, label: "1 download" },
  { id: "5", value: 5, label: "5 downloads" },
  { id: "10", value: 10, label: "10 downloads" },
  { id: "50", value: 50, label: "50 downloads" },
];

export const DEFAULT_DOWNLOAD_ID = "unlimited";

export function expiryById(id: string | null | undefined): ExpiryOption | undefined {
  return EXPIRY_OPTIONS.find((option) => option.id === id);
}

export function downloadById(id: string | null | undefined): DownloadOption | undefined {
  return DOWNLOAD_OPTIONS.find((option) => option.id === id);
}

/** "482917" → "482 917": easier to read out loud. */
export function formatCode(code: string | null | undefined): string {
  if (!code) return "";
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export const CODE_MODE = {
  id: "key",
  label: "Code",
  hint: "10 minutes",
} as const;

export const LINK_MODE = {
  id: "link",
  label: "Link",
  hint: "7 days max",
} as const;
