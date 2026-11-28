import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export default function NotFound() {
  return (
    <main className="container-x flex flex-col items-center py-20 text-center lg:py-28">
      <p className="display tabular text-[clamp(4rem,12vw,7rem)] font-bold leading-none text-coral-500">404</p>
      <h1 className="mt-4 text-2xl font-bold text-ink-950 sm:text-3xl">That page took a wrong turn</h1>
      <p className="mt-3 max-w-md leading-relaxed text-ink-600">
        The link may be mistyped, or the transfer it pointed to has been removed or expired. Codes and links are temporary
        by design.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link href="/" className="btn btn-primary">
          <Icon name="upload" /> Send a file
        </Link>
        <Link href="/receive" className="btn btn-outline">
          <Icon name="key" /> Enter a code
        </Link>
      </div>
    </main>
  );
}
