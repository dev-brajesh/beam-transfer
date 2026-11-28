import { guard, ok } from "@/lib/http";
import { clientIp, hitRateLimit } from "@/lib/rateLimit";
import { getActiveTransferByKey, getFilesFor, registerDownload, toPublicView } from "@/lib/transfers";
import { normalizeKey } from "@/lib/validation";

export const dynamic = "force-dynamic";

const ATTEMPTS_PER_MINUTE = 20;

/**
 * Looks up a 6-digit code on the server.
 *
 * - A "text" transfer ("Send Link / Message") comes back with its `content`.
 * - A file transfer stored on the server comes back with its file metadata.
 * - 404 when nothing is stored under that code. File codes sent device-to-device
 *   are not stored here, so the receiver falls back to the direct route.
 *
 * Rate limited per network address: a 6-digit code has only 900,000 combinations
 * and a text transfer's content is returned directly.
 */
export async function GET(req: Request) {
  return guard(async () => {
    const key = normalizeKey(new URL(req.url).searchParams.get("key") ?? "");
    if (key.length !== 6) {
      return ok({ error: { code: "bad_key", message: "A code has exactly 6 digits." } }, { status: 400 });
    }
    const limit = hitRateLimit(`receive:${clientIp(req)}`, ATTEMPTS_PER_MINUTE, 60_000);
    if (limit.limited) {
      return ok(
        { error: { code: "rate_limited", message: `Too many attempts. Wait ${limit.retryAfterSeconds} seconds and try again.` } },
        { status: 429 },
      );
    }
    const transfer = await getActiveTransferByKey(key);
    if (!transfer) {
      return ok(
        { error: { code: "not_found", message: "Nothing is stored under that code." } },
        { status: 404 },
      );
    }
    // Count the lookup so the sender can see that the other device opened it.
    void registerDownload(transfer).catch(() => undefined);
    const files = transfer.payloadType === "text" ? [] : await getFilesFor(transfer.id);
    return ok({ transfer: toPublicView(transfer, files) });
  });
}
