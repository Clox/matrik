import "dotenv/config";
if (process.env.MATRIK_MIGRATION_DATABASE_URL)
  process.env.MATRIK_DATABASE_URL = process.env.MATRIK_MIGRATION_DATABASE_URL;
const { database, migrate } = await import("../server/db.js");

try {
  await migrate();
  const appRole = process.env.MATRIK_DB_APP_ROLE || "matrik_app";
  if (!/^[a-z_][a-z0-9_]*$/.test(appRole))
    throw new Error("Ogiltigt databasrollnamn.");
  await database().query(`GRANT USAGE ON SCHEMA public TO ${appRole}`);
  await database().query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${appRole}`);
  await database().query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${appRole}`);
  await database().query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${appRole}`);
  await database().query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${appRole}`);
  console.log("Matriks databasmigreringar är klara.");
} finally {
  await database().end();
}
