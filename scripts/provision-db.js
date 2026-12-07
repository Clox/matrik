import "dotenv/config";
import { Client } from "pg";

const adminUrl=process.env.MATRIK_PG_ADMIN_URL;
const ownerPassword=process.env.MATRIK_PG_OWNER_PASSWORD;
const appPassword=process.env.MATRIK_PG_APP_PASSWORD;
const dbName=process.env.MATRIK_PG_DB || "matrik";
const ownerRole=process.env.MATRIK_PG_OWNER_ROLE || "matrik_owner";
const appRole=process.env.MATRIK_DB_APP_ROLE || "matrik_app";
if (!adminUrl || !ownerPassword || !appPassword)
  throw new Error("Ange MATRIK_PG_ADMIN_URL, MATRIK_PG_OWNER_PASSWORD och MATRIK_PG_APP_PASSWORD i privat miljöfil.");
for(const name of [dbName,ownerRole,appRole])
  if(!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error("Ogiltigt databas- eller rollnamn.");
const client=new Client({connectionString:adminUrl});
await client.connect();
try {
  for(const [role,password] of [[ownerRole,ownerPassword],[appRole,appPassword]]) {
    const found=await client.query("SELECT 1 FROM pg_roles WHERE rolname=$1",[role]);
    if(!found.rowCount) await client.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password.replaceAll("'","''")}'`);
  }
  const found=await client.query("SELECT 1 FROM pg_database WHERE datname=$1",[dbName]);
  if(!found.rowCount) await client.query(`CREATE DATABASE ${dbName} OWNER ${ownerRole}`);
  await client.query(`REVOKE ALL ON DATABASE ${dbName} FROM PUBLIC`);
  await client.query(`GRANT CONNECT ON DATABASE ${dbName} TO ${appRole}`);
  console.log(`Databasen ${dbName} och separata roller är klara.`);
} finally { await client.end(); }
