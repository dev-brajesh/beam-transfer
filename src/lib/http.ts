export class HttpError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = "error") {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

export function ok<T>(data: T, init: ResponseInit = {}): Response {
  return Response.json(data, init);
}

export function fail(status: number, message: string, code = "error"): Response {
  return Response.json({ error: { code, message } }, { status });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const data = await req.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("shape");
    return data as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "Invalid JSON body", "bad_request");
  }
}

/**
 * True when the database exists but has no tables yet (`npm run db:push` not
 * run). Drizzle and libSQL wrap the original error, so the whole cause chain
 * is inspected.
 */
export function isMissingSchema(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 6; depth += 1) {
    if (current instanceof Error && /no such table/i.test(current.message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Wrap a route handler so HttpErrors become clean JSON responses. */
export async function guard(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof HttpError) {
      return fail(err.status, err.message, err.code);
    }
    if (isMissingSchema(err)) {
      console.error("[api] database tables are missing: run `npm run db:push`.");
      return fail(
        503,
        "The database isn't set up yet. Run “npm run db:push” against your Turso database.",
        "database_not_ready",
      );
    }
    console.error("[api] unexpected error", err);
    return fail(500, "Something went wrong on our side. Please try again.", "internal");
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string | undefined | null): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

export function contentDisposition(kind: "attachment" | "inline", fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

/**
 * A small branded HTML page for download links that no longer work. The
 * browser navigates to these directly, so plain text would strand the user.
 */
export function htmlMessage(status: number, title: string, text: string): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f5f0;color:#121a2b;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;padding:24px;box-sizing:border-box}
main{max-width:420px;width:100%;background:#fff;border:1px solid #e6eaf1;border-radius:24px;padding:36px 28px;text-align:center;box-shadow:0 24px 60px -20px rgba(11,18,32,.25)}
h1{font-size:24px;margin:16px 0 8px;letter-spacing:-.02em}p{font-size:15px;line-height:1.6;color:#667085;margin:0 0 24px}
a{display:inline-block;padding:12px 20px;border-radius:12px;font-size:14px;font-weight:600;text-decoration:none;background:#ff6a3d;color:#fff}a.alt{background:#fff;color:#33415c;border:1px solid #d6dce6;margin-left:8px}
</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p><a href="/receive">Enter another code</a><a class="alt" href="/">Send files</a></main></body></html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
