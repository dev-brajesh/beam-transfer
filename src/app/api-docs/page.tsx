import type { Metadata } from "next";
import { Icon, type IconName } from "@/components/ui/Icon";
import { LIMITS, MAX_CHUNK_BYTES, MAX_TRANSFER_GB } from "@/lib/config";

export const metadata: Metadata = {
  title: "API documentation",
  description: "Create transfers, upload files in chunks, resolve 6-digit codes and download files with the Beam HTTP API.",
};

const METHOD_STYLE: Record<string, string> = {
  GET: "bg-mint-100 text-mint-600",
  POST: "bg-signal-100 text-signal-600",
  PATCH: "bg-amber-100 text-amber-500",
  DELETE: "bg-rose-100 text-rose-500",
};

const ENDPOINTS: { method: string; path: string; icon: IconName; title: string; text: string; code: string }[] = [
  {
    method: "POST",
    path: "/api/transfers",
    icon: "plus",
    title: "Create a transfer",
    text: "Describe the files you are about to upload. The response contains a secret token plus the upload and complete URLs. No account or API key is needed.",
    code: `curl -X POST https://beam.example/api/transfers \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "key",
    "files": [{ "name": "trailer.mp4", "size": 734003200, "mimeType": "video/mp4" }]
  }'

→ 201 {
  "transfer": { "id": "…", "type": "key", "status": "uploading", "token": "…" },
  "uploadUrl": "/api/transfers/…/files",
  "completeUrl": "/api/transfers/…/complete"
}

# "type" is "key" (receive with a 6-digit code) or "link".
# Links also accept "expiry" (1h | 24h | 48h | 7d),
# "maxDownloads" (unlimited | 1 | 5 | 10 | 50) and "message".`,
  },
  {
    method: "POST",
    path: "/api/transfers/:id/files",
    icon: "upload",
    title: "Upload a chunk",
    text: "Send raw bytes as the body, one chunk per request. Metadata travels in headers so nothing is parsed or buffered in memory. Repeat until the whole file is stored, then continue with the next file index.",
    code: `curl -X POST https://beam.example/api/transfers/…/files \\
  -H "x-transfer-token: …" \\
  -H "x-file-index: 0" \\
  -H "x-chunk-offset: 0" \\
  -H "x-file-name: trailer.mp4" \\
  -H "x-file-type: video/mp4" \\
  -H "x-file-size: 734003200" \\
  -H "Content-Type: application/octet-stream" \\
  --data-binary @chunk0.bin

→ 201 { "index": 0, "received": 8388608, "complete": false }

# x-chunk-offset  byte offset where this chunk belongs
# x-file-size      total size of the whole file
# If the request fails, send the same offset again, or ask
# GET …/files?token=… for how many bytes are already stored.`,
  },
  {
    method: "GET",
    path: "/api/transfers/:id/files?token=…",
    icon: "gauge",
    title: "Upload progress",
    text: "How many bytes of each file the server already holds. Use it to resume an interrupted upload instead of starting over.",
    code: `curl "https://beam.example/api/transfers/…/files?token=…"

→ 200 {
  "received": [8388608],
  "files": [{ "index": 0, "name": "trailer.mp4", "size": 734003200, "received": 8388608 }]
}`,
  },
  {
    method: "POST",
    path: "/api/transfers/:id/complete",
    icon: "check",
    title: "Activate the transfer",
    text: "Call once every file has uploaded. Code transfers get their 6-digit code here, and the validity clock starts.",
    code: `curl -X POST https://beam.example/api/transfers/…/complete \\
  -H "x-transfer-token: …"

→ 200 { "transfer": { "id": "…", "type": "key", "key": "482917", "status": "active",
                     "expiresAt": "…", "serverNow": "…", "files": [ … ] } }`,
  },
  {
    method: "GET",
    path: "/api/receive?key=482917",
    icon: "key",
    title: "Look up a code",
    text: "File codes are peer-to-peer (WebRTC, signalled with PeerJS) and are never stored here. Codes created with “Send Link / Message” are stored, so they resolve: the response carries payloadType \"text\" and the message in content.",
    code: `curl "https://beam.example/api/receive?key=482917"

→ 200 { "transfer": { "payloadType": "text", "content": "https://example.com",
                     "expiresAt": "…", "serverNow": "…", "files": [] } }

→ 404   # unknown, expired, or a peer-to-peer file code

# Create one:
curl -X POST https://beam.example/api/transfers \\
  -H "Content-Type: application/json" \\
  -d '{ "payloadType": "text", "content": "Meet at https://example.com" }'`,
  },
  {
    method: "GET",
    path: "/api/transfers/:id/download-all",
    icon: "download",
    title: "Download files",
    text: "Streams a single file, or a ZIP built on the fly when the transfer holds several files. Supports HTTP Range requests. Single files live under /files/:fileId.",
    code: `# Everything as one download
curl -L -OJ https://beam.example/api/transfers/…/download-all

# A single file, resuming from byte 1000000
curl -L -OJ -H "Range: bytes=1000000-" \\
  https://beam.example/api/transfers/…/files/…`,
  },
  {
    method: "PATCH",
    path: "/api/transfers/:id",
    icon: "settings",
    title: "Manage a transfer",
    text: "The sender can change a link's expiry, download limit and message (PATCH) or delete the transfer (DELETE). Send the token in the x-transfer-token header.",
    code: `curl -X PATCH https://beam.example/api/transfers/… \\
  -H "x-transfer-token: …" -H "Content-Type: application/json" \\
  -d '{ "expiry": "7d", "maxDownloads": "5", "message": "Enjoy!" }'

curl -X DELETE https://beam.example/api/transfers/… \\
  -H "x-transfer-token: …"`,
  },
];

const STATUS_CODES: [string, string][] = [
  ["200", "Success"],
  ["201", "Transfer created or chunk stored"],
  ["206", "Partial content (Range request)"],
  ["400", "Validation error, see error.message"],
  ["403", "Wrong or missing transfer token"],
  ["404", "Unknown code, link, transfer or file"],
  ["409", "Wrong chunk offset: resume from `received`"],
  ["410", "Transfer expired or deleted"],
  ["413", "Chunk larger than 64 MB"],
  ["429", "Too many attempts, see Retry-After hint in the message"],
];

export default function ApiDocsPage() {
  return (
    <main className="container-x py-12 lg:py-20">
      <header className="max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral-600">For developers</p>
        <h1 className="mt-3 text-3xl font-bold text-ink-950 sm:text-5xl">Beam API</h1>
        <p className="mt-4 text-lg leading-relaxed text-ink-600">
          A plain HTTP API that mirrors the website: create a transfer, stream files in chunks, resolve a code, download.
          JSON in, JSON out, raw bytes for file bodies.
        </p>
      </header>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: "globe" as const, label: "Base URL", value: "https://your-domain" },
          { icon: "lock" as const, label: "Auth", value: "Per-transfer token" },
          { icon: "upload" as const, label: "Chunk size", value: `≤ ${MAX_CHUNK_BYTES / 1024 / 1024} MB` },
          { icon: "hard-drive" as const, label: "Limits", value: `${MAX_TRANSFER_GB} GB · ${LIMITS.maxFiles} files` },
        ].map((fact) => (
          <div key={fact.label} className="card flex items-center gap-3 p-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink-100 text-ink-600">
              <Icon name={fact.icon} className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">{fact.label}</p>
              <p className="truncate text-sm font-semibold text-ink-900">{fact.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-12 grid max-w-5xl gap-6 lg:grid-cols-[260px_1fr]">
        <nav className="lg:sticky lg:top-24 lg:self-start" aria-label="Endpoints">
          <ol className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {ENDPOINTS.map((endpoint, index) => (
              <li key={endpoint.path + endpoint.method} className="shrink-0">
                <a
                  href={`#endpoint-${index}`}
                  className="flex items-center gap-2 rounded-xl border border-ink-100 bg-white px-3 py-2 text-xs font-semibold text-ink-700 transition-colors hover:border-signal-200 hover:bg-signal-50 lg:text-[13px]"
                >
                  <span className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${METHOD_STYLE[endpoint.method]}`}>
                    {endpoint.method}
                  </span>
                  <span className="font-mono">{endpoint.path}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="flex min-w-0 flex-col gap-6">
          {ENDPOINTS.map((endpoint, index) => (
            <section key={endpoint.path + endpoint.method} id={`endpoint-${index}`} className="card scroll-mt-24 p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-3">
                <span className={`rounded-lg px-2 py-1 font-mono text-xs font-bold ${METHOD_STYLE[endpoint.method]}`}>
                  {endpoint.method}
                </span>
                <code className="break-all font-mono text-sm font-semibold text-ink-950">{endpoint.path}</code>
                <span className="ml-auto grid h-9 w-9 place-items-center rounded-xl bg-signal-50 text-signal-600">
                  <Icon name={endpoint.icon} className="h-[18px] w-[18px]" />
                </span>
              </div>
              <h2 className="mt-4 text-lg font-bold text-ink-950">{endpoint.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-600">{endpoint.text}</p>
              <pre className="mt-4 overflow-x-auto rounded-xl bg-ink-950 p-4 font-mono text-[12.5px] leading-relaxed text-ink-100">
                <code>{endpoint.code}</code>
              </pre>
            </section>
          ))}

          <section className="card border-signal-200 bg-signal-50 p-6">
            <h2 className="text-lg font-bold text-ink-950">Status codes</h2>
            <ul className="mt-3 grid gap-2 text-sm text-ink-700 sm:grid-cols-2">
              {STATUS_CODES.map(([code, text]) => (
                <li key={code} className="flex gap-2">
                  <span className="tabular w-9 shrink-0 font-mono font-bold text-signal-600">{code}</span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
