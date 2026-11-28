import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Read TURSO_DATABASE_URL / TURSO_AUTH_TOKEN the same way Next.js and Vercel
// do: real environment variables first, then .env.local, then .env. Neither
// file is committed (see .env.example for the keys you need). Values that are
// already set in the environment always win.
config({ path: ".env.local" });
config({ path: ".env" });

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  throw new Error(
    "TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be set before running drizzle-kit " +
      "(for example in .env.local, or in the shell). See .env.example.",
  );
}

// `npm run db:push` applies src/db/schema.ts to the Turso database above.
// Run it once before the first deployment, and again after any schema change.
export default defineConfig({
  // Turso is SQLite. The installed drizzle-kit (0.31) selects it with its own dialect
  // value and rejects `dialect: "sqlite"` + `driver: "turso"`; drizzle-kit 1.x uses
  // that newer spelling.
  dialect: "turso",
  schema: "./src/db/schema.ts",
  dbCredentials: {
    url,
    authToken,
  },
});
