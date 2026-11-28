import { randomUUID } from "crypto";
import { cookies, headers } from "next/headers";

/**
 * Anonymous device identity. Beam has no accounts: a random, HttpOnly cookie
 * lets a browser recognise its own transfers (for the history page). Every
 * management action also accepts the transfer's secret token, so nothing
 * breaks on browsers that refuse the cookie.
 */
export const DEVICE_COOKIE = "beam_device";
const DEVICE_TTL_SECONDS = 60 * 60 * 24 * 365;

const PRIVATE_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i;

/** Only mark the cookie Secure when the browser really reached us over HTTPS. */
async function isSecureRequest(): Promise<boolean> {
  try {
    const store = await headers();
    const forwarded = store.get("x-forwarded-proto");
    if (forwarded) return forwarded.split(",")[0].trim() === "https";
    if (PRIVATE_HOST.test(store.get("host") ?? "")) return false;
    return process.env.NODE_ENV === "production";
  } catch {
    return false;
  }
}

export async function getDeviceKey(): Promise<string | null> {
  try {
    return (await cookies()).get(DEVICE_COOKIE)?.value ?? null;
  } catch {
    return null;
  }
}

export async function ensureDeviceKey(): Promise<string> {
  const store = await cookies();
  const existing = store.get(DEVICE_COOKIE)?.value;
  if (existing && existing.length >= 16) return existing;
  const key = randomUUID();
  store.set(DEVICE_COOKIE, key, {
    httpOnly: true,
    sameSite: "lax",
    secure: await isSecureRequest(),
    path: "/",
    maxAge: DEVICE_TTL_SECONDS,
  });
  return key;
}
