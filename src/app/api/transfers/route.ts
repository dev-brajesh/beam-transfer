import { ensureDeviceKey, getDeviceKey } from "@/lib/device";
import { guard, ok, readJson } from "@/lib/http";
import { clientIp, hitRateLimit } from "@/lib/rateLimit";
import { cleanupStale, createTextTransfer, createTransfer, listTransfersWithFiles, toOwnerView } from "@/lib/transfers";
import { parseTextContent, parseTransferCreate } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Start a transfer.
 *
 * - `payloadType: "text"` ("Send Link / Message"): the message is stored and the
 *   response already carries the 6-digit code. Nothing else needs to be uploaded.
 * - otherwise (file transfers): validates the declared file list and returns a
 *   secret token plus the URLs used to stream the chunks and finalise the upload.
 */
export async function POST(req: Request) {
  return guard(async () => {
    const limit = hitRateLimit(`create:${clientIp(req)}`, 30, 10 * 60 * 1000);
    if (limit.limited) {
      return ok(
        {
          error: {
            code: "rate_limited",
            message: `Too many transfers were started from this network. Try again in ${Math.max(1, Math.ceil(limit.retryAfterSeconds / 60))} minute(s).`,
          },
        },
        { status: 429 },
      );
    }

    const [body, deviceKey] = await Promise.all([readJson(req), ensureDeviceKey()]);

    if (body.payloadType === "text") {
      const content = parseTextContent(body.content);
      await cleanupStale();
      const transfer = await createTextTransfer({ deviceKey, content });
      return ok(
        {
          transfer: {
            id: transfer.id,
            type: transfer.type,
            payloadType: "text",
            status: transfer.status,
            token: transfer.token,
            key: transfer.key,
            content,
            expiresAt: transfer.expiresAt.toISOString(),
            serverNow: new Date().toISOString(),
          },
        },
        { status: 201 },
      );
    }

    const input = parseTransferCreate(body);
    await cleanupStale();

    const transfer = await createTransfer({
      type: input.type,
      deviceKey,
      message: input.message,
      expirySeconds: input.expirySeconds,
      maxDownloads: input.maxDownloads,
      files: input.files,
    });

    return ok(
      {
        transfer: {
          id: transfer.id,
          type: transfer.type,
          status: transfer.status,
          token: transfer.token,
        },
        uploadUrl: `/api/transfers/${transfer.id}/files`,
        completeUrl: `/api/transfers/${transfer.id}/complete`,
      },
      { status: 201 },
    );
  });
}

/** Transfers started from this browser (recognised by the device cookie). */
export async function GET() {
  return guard(async () => {
    const deviceKey = await getDeviceKey();
    const items = await listTransfersWithFiles(deviceKey);
    return ok({ transfers: items.map(({ transfer, files }) => toOwnerView(transfer, files)) });
  });
}
