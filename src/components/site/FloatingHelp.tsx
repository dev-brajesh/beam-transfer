import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

/**
 * A small, always-available way to reach the help page, in the bottom-right
 * corner. Icon-only on phones; a pill with a label from 640px up.
 */
export function FloatingHelp() {
  return (
    <Link
      href="/help"
      aria-label="Help"
      title="Help"
      className="group fixed bottom-4 right-4 z-40 flex h-11 items-center gap-2 rounded-full bg-ink-900 text-white shadow-float transition-colors hover:bg-ink-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-signal-200 sm:bottom-6 sm:right-6 sm:px-4"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center">
        <Icon name="help" className="h-5 w-5" />
      </span>
      <span className="hidden text-sm font-semibold sm:inline">Help</span>
    </Link>
  );
}
