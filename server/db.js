import fs from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";

let pool;
export function database() {
  if (!pool) {
    if (!process.env.MATRIK_DATABASE_URL)
      throw new Error("MATRIK_DATABASE_URL saknas.");
    pool = new Pool({
      connectionString: process.env.MATRIK_DATABASE_URL,
      max: Number(process.env.MATRIK_DATABASE_POOL_SIZE || 10),
      application_name: "matrik",
    });
  }
  return pool;
}

export async function transaction(fn) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function migrate() {
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(489172042)");
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const dir = path.resolve(import.meta.dirname, "../migrations");
    for (const name of (await fs.readdir(dir)).filter((item) => /^\d+_.*\.sql$/.test(item)).sort()) {
      const { rowCount } = await client.query("SELECT 1 FROM schema_migrations WHERE name = $1", [name]);
      if (rowCount) continue;
      await client.query(await fs.readFile(path.join(dir, name), "utf8"));
      await client.query("INSERT INTO schema_migrations(name) VALUES($1)", [name]);
    }
  });
}
