import "dotenv/config";
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { stateFingerprintSql, stateFingerprintSqlFor } from "./backup-state.js";

const dirArg=process.argv.indexOf("--backup-dir");
if (dirArg<0 || !process.argv[dirArg+1]) throw new Error("Ange --backup-dir.");
const dir=path.resolve(process.argv[dirArg+1]);
const recordSnapshot=process.argv.includes("--record-snapshot");
const manifest=JSON.parse(await fs.readFile(path.join(dir,"manifest.json"),"utf8"));
const hash=async (file)=>{ const digest=crypto.createHash("sha256"); for await(const part of createReadStream(file)) digest.update(part); return digest.digest("hex"); };
for(const [name,expected] of Object.entries(manifest.files))
  if(await hash(path.join(dir,name))!==expected) throw new Error(`Fel kontrollsumma: ${name}`);
if (manifest.format === "matrik-offsite-v1") {
  for (const required of manifest.requiredLocalFiles || [])
    await fs.access(path.join(dir,required));
} else if (manifest.requiredLocalFiles?.length) {
  const archived = new Set(execFileSync("tar", ["-tzf", path.join(dir,"files.tar.gz")], { encoding:"utf8", maxBuffer:8*1024*1024 }).trim().split("\n"));
  for (const required of manifest.requiredLocalFiles)
    if (!archived.has(required) && !archived.has(`${required}/`))
      throw new Error(`Backupfil saknas i arkivet: ${required}`);
}

const container=process.env.MATRIK_PG_CONTAINER;
if (!container || !/^[a-zA-Z0-9_-]+$/.test(container)) throw new Error("MATRIK_PG_CONTAINER krävs.");
const testDb=`matrik_verify_${Date.now()}`;
async function docker(args, input=null) {
  const child=spawn("docker",["exec",...(input?["-i"]:[]),container,...args],{stdio:[input?"pipe":"ignore","pipe","pipe"]});
  if(input) createReadStream(input).pipe(child.stdin);
  let out="",err="";
  child.stdout.on("data",part=>{out+=part;});
  child.stderr.on("data",part=>{err+=part;});
  const [code]=await once(child,"close");
  if(code!==0) throw new Error(`Återställningskontroll misslyckades: ${err.slice(-2000)}`);
  return out;
}
const sql=`SELECT json_build_object(
  'accounts',(SELECT count(*)::int FROM accounts),
  'households',(SELECT count(*)::int FROM households),
  'memberships',(SELECT count(*)::int FROM memberships),
  'people',(SELECT count(*)::int FROM people),
  'ratings',(SELECT count(*)::int FROM ratings),
  'rating_history',(SELECT count(*)::int FROM rating_history),
  'operations',(SELECT count(*)::int FROM applied_operations),
  'meals',(SELECT coalesce(sum(jsonb_array_length(document->'entries')),0)::int FROM household_plans),
  'shopping_history',(SELECT coalesce(sum(jsonb_array_length(document->'history')),0)::int FROM household_plans))`;
await docker(["psql","-U","postgres","-v","ON_ERROR_STOP=1","-c",`CREATE DATABASE ${testDb}`]);
try {
  await docker(["pg_restore","-U","postgres","-d",testDb,"--no-owner","--no-acl"],path.join(dir,"database.dump"));
  const actual=JSON.parse((await docker(["psql","-U","postgres","-d",testDb,"-At","-c",sql])).trim());
  const fingerprintSql=recordSnapshot ? stateFingerprintSql : stateFingerprintSqlFor(Object.keys(manifest.stateFingerprints || {}));
  const restored=JSON.parse((await docker(["psql","-U","postgres","-d",testDb,"-At","-c",fingerprintSql])).trim());
  if(recordSnapshot) {
    manifest.counts=actual;
    manifest.stateFingerprints=restored;
    const temporary=path.join(dir,"manifest.json.tmp");
    await fs.writeFile(temporary,JSON.stringify(manifest,null,2),{mode:0o600,flag:"wx"});
    await fs.rename(temporary,path.join(dir,"manifest.json"));
  } else {
    if(!manifest.counts || !manifest.stateFingerprints)
      throw new Error("Backupmanifestet saknar data från den återställda databasen.");
    for(const [key,value] of Object.entries(manifest.counts))
      if(Number(actual[key])!==Number(value)) throw new Error(`Återställd ${key} avviker: ${actual[key]} mot ${value}`);
    for(const [table,expected] of Object.entries(manifest.stateFingerprints))
      if(restored[table]!==expected) throw new Error(`Återställd data avviker i ${table}.`);
  }
  console.log(JSON.stringify({verified:true,counts:actual,backup:dir}));
} finally {
  await docker(["psql","-U","postgres","-v","ON_ERROR_STOP=1","-c",`DROP DATABASE ${testDb}`]);
}
