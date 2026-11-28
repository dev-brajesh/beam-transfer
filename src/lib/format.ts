/** Client-safe formatting helpers. */

export function formatBytes(bytes: number, digits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exp;
  const rounded = exp === 0 ? value : Number(value.toFixed(digits));
  return `${rounded.toLocaleString("en-US")} ${units[exp]}`;
}

export function formatDateTime(date: Date | string | number): string {
  const d = new Date(date);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

export function formatDate(date: Date | string | number): string {
  const d = new Date(date);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(
    d,
  );
}

export interface TimeLeft {
  total: number;
  expired: boolean;
  label: string;
  short: string;
}

/** Human readable remaining time, e.g. "9m 42s", "1d 3h", "47h 10m". */
export function timeLeft(expiresAt: Date | string | number, now: number = Date.now()): TimeLeft {
  const target = new Date(expiresAt).getTime();
  const total = Math.max(0, Math.floor((target - now) / 1000));
  const expired = target - now <= 0;
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;

  let label: string;
  let short: string;
  if (days > 0) {
    label = `${days}d ${hours}h`;
    short = `${days}d ${hours}h`;
  } else if (hours > 0) {
    label = `${hours}h ${minutes}m`;
    short = `${hours}h ${String(minutes).padStart(2, "0")}m`;
  } else {
    label = `${minutes}m ${seconds}s`;
    short = `${minutes}:${String(seconds).padStart(2, "0")}`;
  }
  return { total, expired, label, short };
}

export function plural(count: number, singular: string, pluralWord?: string): string {
  return count === 1 ? singular : (pluralWord ?? `${singular}s`);
}

export function fileTypeLabel(mime: string, name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (mime.startsWith("image/")) return "Image";
  if (mime.startsWith("video/")) return "Video";
  if (mime.startsWith("audio/")) return "Audio";
  if (mime.includes("pdf") || ext === "pdf") return "PDF";
  if (mime.includes("zip") || ["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "Archive";
  if (["doc", "docx", "txt", "md", "rtf", "odt", "pages"].includes(ext) || mime.startsWith("text/")) return "Document";
  if (["xls", "xlsx", "csv", "numbers"].includes(ext)) return "Spreadsheet";
  if (["ppt", "pptx", "key"].includes(ext)) return "Presentation";
  if (["js", "ts", "json", "html", "css", "py"].includes(ext)) return "Code";
  return "File";
}

export function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
