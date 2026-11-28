import { fileTypeLabel } from "@/lib/format";
import { Icon, type IconName } from "./Icon";

export interface FileKind {
  icon: IconName;
  bg: string;
  fg: string;
  label: string;
}

export function fileKind(mimeType: string, name: string): FileKind {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (mimeType.startsWith("image/")) return { icon: "image", bg: "bg-violet-100", fg: "text-violet-500", label: "Image" };
  if (mimeType.startsWith("video/")) return { icon: "film", bg: "bg-coral-100", fg: "text-coral-600", label: "Video" };
  if (mimeType.startsWith("audio/")) return { icon: "music", bg: "bg-amber-100", fg: "text-amber-500", label: "Audio" };
  if (mimeType.includes("pdf") || ext === "pdf") return { icon: "file-text", bg: "bg-rose-100", fg: "text-rose-500", label: "PDF" };
  if (mimeType.includes("zip") || ["zip", "rar", "7z", "tar", "gz"].includes(ext)) {
    return { icon: "archive", bg: "bg-ink-100", fg: "text-ink-600", label: "Archive" };
  }
  if (mimeType.startsWith("text/") || ["doc", "docx", "txt", "md", "rtf", "odt", "pages"].includes(ext)) {
    return { icon: "file-text", bg: "bg-signal-100", fg: "text-signal-600", label: "Document" };
  }
  if (["xls", "xlsx", "csv", "numbers"].includes(ext)) return { icon: "chart", bg: "bg-mint-100", fg: "text-mint-600", label: "Spreadsheet" };
  if (["ppt", "pptx", "key"].includes(ext)) return { icon: "layers", bg: "bg-coral-100", fg: "text-coral-600", label: "Presentation" };
  if (["js", "ts", "json", "html", "css", "py", "sh"].includes(ext)) return { icon: "file-text", bg: "bg-ink-100", fg: "text-ink-700", label: "Code" };
  return { icon: "file", bg: "bg-ink-100", fg: "text-ink-500", label: fileTypeLabel(mimeType, name) };
}

export function FileIcon({ mimeType, name, size = "md" }: { mimeType: string; name: string; size?: "sm" | "md" | "lg" }) {
  const kind = fileKind(mimeType, name);
  const box = size === "sm" ? "h-8 w-8 rounded-lg" : size === "lg" ? "h-12 w-12 rounded-xl" : "h-10 w-10 rounded-[0.7rem]";
  const icon = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-5 w-5" : "h-[18px] w-[18px]";
  return (
    <span className={`grid shrink-0 place-items-center ${box} ${kind.bg} ${kind.fg}`} title={kind.label}>
      <Icon name={kind.icon} className={icon} />
    </span>
  );
}
