import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export function Logo({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" className={`group inline-flex items-center gap-2.5 rounded-xl ${className}`} aria-label={`${APP_NAME} home`}>
      <span className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-xl bg-ink-950 shadow-[0_6px_16px_-6px_rgba(11,18,32,0.5)] transition-transform duration-200 ease-out group-hover:-rotate-6 group-hover:scale-105">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path d="M3.6 11.3 20.6 4l-5.7 16.5a.6.6 0 0 1-1.12.1l-2.4-6.2a1 1 0 0 0-.57-.57l-6.2-2.4a.6.6 0 0 1 0-1.13Z" fill="#FF6A3D" />
          <path d="m11.4 14.2 9.2-10.2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>
      {!compact && <span className="display text-[22px] font-bold tracking-tight text-ink-950">{APP_NAME.toLowerCase()}</span>}
    </Link>
  );
}
