/**
 * Client-side clock that follows the server. Expiry is decided on the server,
 * so countdowns must use the server's idea of "now" — otherwise a phone whose
 * clock is a few minutes off would show a code as expired while it still works.
 */
let offsetMs = 0;
let synced = false;

export function syncClock(serverNowIso: string | null | undefined): void {
  if (!serverNowIso) return;
  const server = new Date(serverNowIso).getTime();
  if (!Number.isFinite(server)) return;
  offsetMs = server - Date.now();
  synced = true;
}

/** Current time in ms, aligned with the server once a response has been seen. */
export function serverNow(): number {
  return Date.now() + offsetMs;
}

export function isClockSynced(): boolean {
  return synced;
}
