/**
 * Tiny in-memory sliding-window rate limiter. A 6-digit code has only 900,000
 * combinations, so code lookups must not be brute-forceable. Single-process
 * by design, which matches how the app runs.
 */
const buckets = new Map<string, number[]>();
const SWEEP_INTERVAL_MS = 60_000;

export interface RateLimitResult {
  limited: boolean;
  retryAfterSeconds: number;
}

export function hitRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  const recent = (buckets.get(key) ?? []).filter((timestamp) => timestamp > cutoff);

  if (recent.length >= limit) {
    buckets.set(key, recent);
    return { limited: true, retryAfterSeconds: Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000)) };
  }

  recent.push(now);
  buckets.set(key, recent);
  return { limited: false, retryAfterSeconds: 0 };
}

function sweep(): void {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [key, timestamps] of buckets) {
    const kept = timestamps.filter((timestamp) => timestamp > cutoff);
    if (kept.length) buckets.set(key, kept);
    else buckets.delete(key);
  }
}

const timer = setInterval(sweep, SWEEP_INTERVAL_MS);
// Never keep the process alive just for the sweeper.
if (typeof timer.unref === "function") timer.unref();

/** Best-effort client IP from the proxies in front of the app. */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}
