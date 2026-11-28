import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/config";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Send files", href: "/#send" },
      { label: "Receive with a code", href: "/receive" },
      
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Help center", href: "/help" },
      { label: "API documentation", href: "/api-docs" },
      { label: "About", href: "/about" },
      { label: "Privacy & terms", href: "/legal" },
    ],
  },
  {
    title: "Contact",
    links: [
      { label: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}` },
      { label: "Report a link", href: `mailto:${SUPPORT_EMAIL}?subject=Report%20a%20link` },
    ],
  },
];

export function Footer() {
  return (
    <footer className="mt-auto border-t border-ink-100 bg-paper-2">
      <div className="container-x grid gap-10 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Link href="/" className="inline-flex items-center gap-2.5" aria-label={`${APP_NAME} home`}>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink-950">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
                <path d="M3.6 11.3 20.6 4l-5.7 16.5a.6.6 0 0 1-1.12.1l-2.4-6.2a1 1 0 0 0-.57-.57l-6.2-2.4a.6.6 0 0 1 0-1.13Z" fill="#FF6A3D" />
                <path d="m11.4 14.2 9.2-10.2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </span>
            <span className="display text-xl font-bold tracking-tight text-ink-950">{APP_NAME.toLowerCase()}</span>
          </Link>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-500">
            Send files from one device and receive them on another with a 6-digit code. Files go straight from device to device. Free, no account, up to 10 GB.
          </p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {["Chrome", "Safari", "Firefox", "Edge"].map((browser) => (
              <li key={browser} className="chip">
                <Icon name="globe" className="h-3.5 w-3.5 text-signal-600" /> {browser}
              </li>
            ))}
          </ul>
        </div>
        {COLUMNS.map((column) => (
          <div key={column.title}>
            <h3 className="text-xs font-bold uppercase tracking-[0.12em] text-ink-500">{column.title}</h3>
            <ul className="mt-4 space-y-2.5">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="break-all text-sm text-ink-700 transition-colors hover:text-signal-600">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-ink-100">
        <div className="container-x flex flex-col gap-2 py-5 text-xs text-ink-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} {APP_NAME}. Free for everyone.</p>
          <p className="flex items-center gap-1.5">
            <Icon name="lock" className="h-3.5 w-3.5 text-mint-600" /> Encrypted in transit. Files are deleted automatically when they expire.
          </p>
        </div>
      </div>
    </footer>
  );
}
