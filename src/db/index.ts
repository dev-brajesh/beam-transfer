import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

/**
 * Turso database (libSQL). Both values come from the environment:
 *
 *   TURSO_DATABASE_URL   e.g. libsql://your-db-your-org.turso.io
 *   TURSO_AUTH_TOKEN
 *
 * Locally they belong in .env.local (never committed); on Vercel, in
 * Settings → Environment Variables. See .env.example.
 */
const url = process.env.TURSO_DATABASE_URL?.trim();
const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || undefined;

if (!url) {
  throw new Error(
    "TURSO_DATABASE_URL is not set. Add it to .env.local for local development, or to the project's Environment Variables on Vercel. See .env.example.",
  );
}
if (!authToken && !url.startsWith("file:")) {
  throw new Error("TURSO_AUTH_TOKEN is not set. It is required to connect to a Turso database.");
}

const globalForDb = globalThis as typeof globalThis & {
  __beamTurso?: ReturnType<typeof createClient>;
};

// One client per process. During development, hot reload re-evaluates this
// module, so the client is kept on globalThis rather than reopened. On
// serverless platforms each warm function instance simply keeps its own.
export const client = globalForDb.__beamTurso ?? createClient({ url, authToken });
if (process.env.NODE_ENV !== "production") {
  globalForDb.__beamTurso = client;
}

export const db = drizzle(client);
