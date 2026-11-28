import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Reads a real table, so this also fails when `npm run db:push` hasn't been run.
    // (`all`, not `get`: with this driver version `get` fails on raw SQL.)
    await db.all(sql`select 1 as ok from transfers limit 1`);
    return Response.json({ ok: true, database: "turso" });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
