"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./Logo";

const NAV = [
  { href: "/#send", label: "Send", active: (path: string) => path === "/" },
  { href: "/receive", label: "Receive", active: (path: string) => path === "/receive" },
  { href: "/help", label: "Help", active: (path: string) => path === "/help" },
];

/** Just the logo and three links, so they fit on one line at every width (no menu button needed). */
export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 border-b border-ink-100/80 bg-paper/85 backdrop-blur-md">
      <nav className="container-wide flex h-16 items-center justify-between gap-4" aria-label="Main">
        <Logo />
        <ul className="flex items-center gap-0.5 sm:gap-1">
          {NAV.map((item) => {
            const active = item.active(pathname);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-lg px-2.5 py-2 text-sm font-medium transition-colors sm:px-3 ${
                    active ? "bg-ink-100 text-ink-950" : "text-ink-600 hover:bg-ink-100/70 hover:text-ink-950"
                  }`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
