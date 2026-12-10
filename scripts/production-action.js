import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { parse as parseEnv } from "dotenv";
import { deploy, rollback } from "./production-flow.js";

const action = process.argv[2];
const option = name => { const i=process.argv.indexOf(name); return i<0 ? null : process.argv[i+1]; };
const target = option("--target");
if (!["deploy","rollback","reconcile"].includes(action) || !/^[a-f0-9]{40}$/.test(target || ""))
  throw new Error("Använd prod:deploy/prod:rollback -- --target EXAKT_40_TECKENS_SHA --confirm EXAKT_40_TECKENS_SHA.");
const simulationRoot = option("--simulate");
if (!simulationRoot && (option("--confirm") !== target || process.env.MATRIK_PRODUCTION_ACTION !== `${action}:${target}`))
  throw new Error("Produktionsåtgärd kräver exakt --confirm och MATRIK_PRODUCTION_ACTION=åtgärd:revision efter uttrycklig beställning.");
const run = (command,args,cwd,env) => execFileSync(command,args,{cwd,env,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:8*1024*1024}).trim();
const root = path.resolve(import.meta.dirname,"..");
const head = run("git",["rev-parse","HEAD"],root);
if (!simulationRoot && action === "deploy" && head !== target) throw new Error("Målrevisionen måste vara denna arbetskopias HEAD.");
if (!simulationRoot && run("git",["status","--porcelain=v1"],root)) throw new Error("Utvecklingsarbetskopian har ocommittade ändringar.");

async function subprocess(command,args,cwd,env) {
  const child=spawn(command,args,{cwd,env,stdio:"inherit"});
  const [code]=await once(child,"close");
  if (code!==0) throw new Error(`${command} avslutades med ${code}.`);
}
async function withLock(lock,work) {
  await fs.mkdir(path.dirname(lock),{recursive:true,mode:0o700});
  await fs.mkdir(lock,{mode:0o700}).catch(error=>{ if(error.code==="EEXIST") throw new Error(`Produktionslås finns redan: ${lock}`); throw error; });
  try { await fs.writeFile(path.join(lock,"owner.json"),JSON.stringify({pid:process.pid,action,target,startedAt:new Date().toISOString()}),{mode:0o600}); return await work(); }
  finally { await fs.rm(lock,{recursive:true,force:true}); }
}
async function fakeAdapter(dir) {
  const resolved=await fs.realpath(dir);
  const temp=await fs.realpath(os.tmpdir());
  if (!resolved.startsWith(`${temp}${path.sep}`) || !(await fs.lstat(path.join(resolved,".matrik-simulation")).then(s=>s.isFile()).catch(()=>false)))
    throw new Error("Simulering kräver markerad katalog under systemets temporära katalog.");
  const stateFile=path.join(resolved,"state.json");
  if(!(await fs.lstat(stateFile)).isFile())throw new Error("Simuleringsstatus måste vara en vanlig fil.");
  const logFile=path.join(resolved,"operations.log");
  const logState=await fs.lstat(logFile).catch(error=>{if(error.code==="ENOENT")return null;throw error;});
  if(logState && !logState.isFile())throw new Error("Simuleringslogg måste vara en vanlig fil.");
  const state=JSON.parse(await fs.readFile(stateFile,"utf8"));
  const log=async step=>fs.appendFile(logFile,`${step}\n`);
  return {
    inspect:async()=>({revision:state.revision,active:state.active,clean:state.clean,correctDirectory:true,ancestor:state.ancestor,pushed:state.pushed}),
    migrations:async()=>state.migrations||[],
    testFull:async()=>{await log("test:full"); if(state.fail==="test")throw new Error("Simulerat testfel.");},
    build:async()=>{await log("build"); if(state.fail==="build")throw new Error("Simulerat byggfel.");},
    completeBackup:async()=>{await log("backup:complete"); if(state.fail==="backup")throw new Error("Simulerat backupfel."); return state.nextBackup||"backup-simulated";},
    verifyBackup:async()=>{await log("backup:verify"); if(state.fail==="verify")throw new Error("Simulerat återställningsfel.");},
    migrate:async()=>{await log("db:migrate"); if(state.fail==="migrate")throw new Error("Simulerat migreringsfel.");},
    install:async revision=>{await log(`install:${revision}`); if(state.fail==="install")throw new Error("Simulerat installationsfel."); state.revision=revision;},
    recover:async revision=>{await log(`recover:${revision}`); state.revision=revision; state.active=true;},
    restart:async()=>{await log("restart"); state.active=true;},
    verifyRunning:async revision=>{await log("verify:service,web,api,db"); if(state.fail==="health"||state.revision!==revision)throw new Error("Simulerad driftkontroll misslyckades.");},
    record:async entry=>{await log("record"); state.lastDeployment=entry.kind==="deploy"?entry:state.lastDeployment; await fs.writeFile(stateFile,JSON.stringify(state,null,2));},
    lastDeployment:async()=>state.lastDeployment,
    sameData:async()=>state.sameData,
  };
}
async function realAdapter() {
  if (process.platform!=="linux") throw new Error("Produktionsverktyget måste köras på verifierad Linuxserver; fjärranslutning sker separat.");
  const props=run("systemctl",["--user","show","matrik.service","-p","ActiveState","-p","MainPID","-p","WorkingDirectory","--no-pager"],root);
  const values=Object.fromEntries(props.split("\n").map(line=>line.split(/=(.*)/s).slice(0,2)));
  const prod=await fs.realpath(values.WorkingDirectory);
  if (prod===await fs.realpath(root) || !prod.endsWith(`${path.sep}matrik-production`)) throw new Error("Oväntad produktionskatalog.");
  const runtime=parseEnv(await fs.readFile(path.join(prod,".local/prod-runtime.env")));
  const provisionFile=path.join(prod,".local/prod-provision.env");
  const provision=await fs.readFile(provisionFile).then(parseEnv).catch(error=>{if(error.code==="ENOENT")return {};throw error;});
  const offsiteFile=path.join(os.homedir(),".config/matrik-backup/production.env");
  const offsite=await fs.readFile(offsiteFile).then(parseEnv).catch(error=>{if(error.code==="ENOENT")return {};throw error;});
  const env={...process.env,...runtime,...offsite};
  const before=run("git",["rev-parse","HEAD"],prod);
  const logFile=path.join(prod,".local/production-actions.jsonl");
  const backupRoot=path.resolve(runtime.MATRIK_BACKUP_DEST_DIR||path.join(prod,".local/backups/complete"));
  const service=()=>{
    const raw=run("systemctl",["--user","show","matrik.service","-p","ActiveState","-p","MainPID","-p","WorkingDirectory","--no-pager"],root);
    return Object.fromEntries(raw.split("\n").map(line=>line.split(/=(.*)/s).slice(0,2)));
  };
  return {
    backupRoot:async()=>backupRoot,
    inspect:async()=>{
      const current=service();
      const revision=run("git",["rev-parse","HEAD"],prod);
      const pid=Number(current.MainPID);
      const processDir=pid>0 ? await fs.realpath(`/proc/${pid}/cwd`).catch(()=>null) : null;
      const ancestor=run("git",["merge-base",revision,target],root)===revision;
      const pushed=Boolean(run("git",["for-each-ref","--contains",target,"--format=%(refname)","refs/remotes/origin"],root));
      return {revision,active:current.ActiveState==="active",clean:!run("git",["status","--porcelain=v1"],prod),
        correctDirectory:current.WorkingDirectory===prod && processDir===prod,ancestor,pushed};
    },
    migrations:async(from,to)=>{
      const lines=run("git",["diff","--name-status",from,to,"--","migrations"],root).split("\n").filter(Boolean);
      if(lines.some(line=>!line.startsWith("A\t"))) throw new Error("Ändrade eller borttagna migreringar kräver manuell driftsättningsplan.");
      return lines.map(line=>line.slice(2));
    },
    testFull:async()=>subprocess("npm",["run","test:full"],root,process.env),
    build:async()=>subprocess("npm",["run","build"],root,process.env),
    completeBackup:async()=>{
      const previous=new Set(await fs.readdir(backupRoot).catch(()=>[]));
      await subprocess("systemctl",["--user","start","matrik-editorial-backup.service"],prod,process.env);
      if(run("systemctl",["--user","show","matrik-editorial-backup.service","-p","Result","--value"],prod)!=="success")
        throw new Error("Komplett backup avslutades inte framgångsrikt.");
      const added=(await fs.readdir(backupRoot,{withFileTypes:true}))
        .filter(entry=>entry.isDirectory() && /^\d{4}-\d{2}-\d{2}T/.test(entry.name) && !previous.has(entry.name))
        .map(entry=>entry.name).sort();
      if(added.length!==1) throw new Error("En unik ny backup kunde inte identifieras.");
      const backup=path.join(backupRoot,added[0]);
      const manifest=JSON.parse(await fs.readFile(path.join(backup,"manifest.json")));
      if(!manifest.includesEditorial || !manifest.stateFingerprints) throw new Error("Backupen saknar komplett redaktionellt underlag eller återställningsavtryck.");
      return backup;
    },
    verifyBackup:async backup=>{
      await subprocess(process.execPath,["scripts/verify-backup.js","--backup-dir",backup],prod,env);
      if (env.MATRIK_DEPLOY_OFFSITE_REQUIRED === "1") {
        const dual=Boolean(env.MATRIK_OFFSITE_TARGETS_FILE);
        await subprocess("python3",dual
          ? [path.join(root,"scripts/backup-multi.py"),"--protect-deployment","--backup-dir",backup]
          : [path.join(root,"scripts/backup-offsite.py"),"backup","--protect-deployment","--backup-dir",backup],root,env);
      }
      await fs.writeFile(path.join(backup,".matrik-deployment-hold"),JSON.stringify({action,target,at:new Date().toISOString()}),{mode:0o600});
    },
    verifyBackupContents:async backup=>subprocess(process.execPath,["scripts/verify-backup.js","--backup-dir",backup],prod,env),
    migrate:async()=>subprocess(process.execPath,["scripts/migrate-db.js"],root,{...env,...provision}),
    install:async revision=>{
      const current=service();
      if(current.ActiveState!=="active" || current.WorkingDirectory!==prod ||
          await fs.realpath(`/proc/${current.MainPID}/cwd`).catch(()=>null)!==prod)throw new Error("Tjänsten ändrades före kodbyte.");
      if(run("git",["rev-parse","HEAD"],prod)!==before || run("git",["status","--porcelain=v1"],prod))
        throw new Error("Produktionsrevisionen eller arbetskopian ändrades före kodbyte.");
      await subprocess("git",["fetch","origin","--prune"],prod,process.env);
      if(run("git",["rev-parse",revision],prod)!==revision)throw new Error("Målrevisionen finns inte på produktionsservern efter Git-hämtning.");
      await subprocess("systemctl",["--user","stop","matrik.service"],prod,process.env);
      await subprocess("git",["checkout","--detach",revision],prod,process.env);
      await subprocess("npm",["ci"],prod,env);
      await subprocess("npm",["run","build"],prod,env);
    },
    recover:async revision=>{
      if(service().ActiveState==="active") {
        if(run("git",["rev-parse","HEAD"],prod)===revision)return;
        throw new Error("Tjänsten kan ha tagit emot nya skrivningar; automatisk kodåtergång avbruten.");
      }
      await subprocess("git",["checkout","--detach",revision],prod,process.env);
      await subprocess("npm",["ci"],prod,env);
      await subprocess("npm",["run","build"],prod,env);
      await subprocess("systemctl",["--user","start","matrik.service"],prod,process.env);
      const current=service();
      if(current.ActiveState!=="active" || run("git",["rev-parse","HEAD"],prod)!==revision)
        throw new Error("Tidigare revision kunde inte återstartas.");
    },
    restart:async()=>subprocess("systemctl",["--user","start","matrik.service"],prod,process.env),
    verifyRunning:async revision=>{
      const current=service();
      if(current.ActiveState!=="active" || current.WorkingDirectory!==prod ||
          await fs.realpath(`/proc/${current.MainPID}/cwd`)!==prod || run("git",["rev-parse","HEAD"],prod)!==revision)
        throw new Error("Fel tjänst, katalog eller revision efter start.");
      const port=Number(runtime.PORT||4173);
      if(!Number.isInteger(port)||port<1||port>65535)throw new Error("Ogiltig produktionsport.");
      for(const route of ["/","/api/status"]){
        let lastError;
        for(let attempt=0;attempt<30;attempt++) {
          try {
            const response=await fetch(`http://127.0.0.1:${port}${route}`,{signal:AbortSignal.timeout(1000)});
            if(!response.ok)throw new Error(`Driftkontroll ${route} svarade ${response.status}.`);
            if(route==="/api/status" && !(await response.json()).configured)throw new Error("API är inte konfigurerat.");
            lastError=null;
            break;
          } catch(error) {
            lastError=error;
            if(attempt<29)await new Promise(resolve=>setTimeout(resolve,1000));
          }
        }
        if(lastError)throw lastError;
      }
      if(run("docker",["exec",runtime.MATRIK_PG_CONTAINER,"psql","-U",runtime.MATRIK_PG_OWNER_ROLE||"matrik_owner","-d",runtime.MATRIK_PG_DB||"matrik","-At","-c","SELECT 1"],prod)!=="1")
        throw new Error("Databaskontroll misslyckades.");
    },
    record:async entry=>fs.appendFile(logFile,`${JSON.stringify({...entry,at:new Date().toISOString()})}\n`,{mode:0o600}),
    lastDeployment:async()=>{
      const contents=(await fs.readFile(logFile,"utf8").catch(error=>{if(error.code==="ENOENT")return "";throw error;})).trim();
      return contents ? JSON.parse(contents.split("\n").at(-1)) : null;
    },
    sameData:async(a,b)=>{
      const first=JSON.parse(await fs.readFile(path.join(a,"manifest.json")));
      const second=JSON.parse(await fs.readFile(path.join(b,"manifest.json")));
      if(JSON.stringify(first.stateFingerprints)!==JSON.stringify(second.stateFingerprints))return false;
      const external=Object.keys(first.files).filter(name=>name.startsWith("external/")).sort();
      if(JSON.stringify(external)!==JSON.stringify(Object.keys(second.files).filter(name=>name.startsWith("external/")).sort()) ||
          external.some(name=>first.files[name]!==second.files[name]))return false;
      // Local configuration, prices, image choices and catalog must also remain unchanged.
      const members=run("tar",["-tzf",path.join(a,"files.tar.gz")],prod).split("\n").filter(name=>name&&!name.endsWith("/"));
      const other=run("tar",["-tzf",path.join(b,"files.tar.gz")],prod).split("\n").filter(name=>name&&!name.endsWith("/"));
      if(JSON.stringify(members.sort())!==JSON.stringify(other.sort()))return false;
      for(const name of members){
        const digest=async file=>new Promise((resolve,reject)=>{
          const child=spawn("tar",["-xOzf",file,name],{cwd:prod,stdio:["ignore","pipe","pipe"]});
          const hash=crypto.createHash("sha256"); let err="";
          child.stdout.on("data",part=>hash.update(part));
          child.stderr.on("data",part=>{err+=part;});
          child.on("close",code=>code===0?resolve(hash.digest("hex")):reject(new Error(err)));
        });
        if(await digest(path.join(a,"files.tar.gz"))!==await digest(path.join(b,"files.tar.gz")))return false;
      }
      return true;
    },
  };
}

const adapter=simulationRoot ? await fakeAdapter(simulationRoot) : await realAdapter();
const lock=simulationRoot ? path.join(await fs.realpath(simulationRoot),"deploy.lock") : path.join(os.homedir(),".local/share/matrik-production-deploy.lock");
const assessmentPath=option("--migration-assessment");
const assessment=assessmentPath ? JSON.parse(await fs.readFile(path.resolve(assessmentPath),"utf8")) : null;
const reconcile=async()=>{
  if(simulationRoot)throw new Error("Avstämning gäller bara en faktisk driftsättning.");
  const from=option("--from");
  const backupPath=option("--backup-dir");
  if(!/^[a-f0-9]{40}$/.test(from||"") || !backupPath)throw new Error("Avstämning kräver --from och --backup-dir.");
  const release=await adapter.inspect();
  if(release.revision!==target || !release.active || !release.clean || !release.correctDirectory || !release.pushed)
    throw new Error("Produktionsrevision eller driftstatus avviker vid avstämning.");
  if(run("git",["merge-base",from,target],root)!==from || (await adapter.migrations(from,target)).length)
    throw new Error("Tidigare revision eller migreringar kan inte verifieras.");
  const existing=await adapter.lastDeployment();
  if(existing?.to===target)throw new Error("Driftsättningen är redan journalförd.");
  const backup=await fs.realpath(backupPath);
  const backupRoot=await fs.realpath(path.dirname(backup));
  if(backupRoot!==await fs.realpath(await adapter.backupRoot()))
    throw new Error("Backupkatalogen kan inte verifieras.");
  const marker=JSON.parse(await fs.readFile(path.join(backup,".matrik-deployment-hold"),"utf8"));
  const manifest=JSON.parse(await fs.readFile(path.join(backup,"manifest.json"),"utf8"));
  if(marker.action!=="deploy" || marker.target!==target || !manifest.includesEditorial || !manifest.stateFingerprints)
    throw new Error("Driftsättningsbackupen kan inte verifieras.");
  await adapter.verifyBackupContents(backup);
  await adapter.verifyRunning(target);
  await adapter.record({kind:"deploy",from,to:target,backup,migrations:[]});
  return {from,to:target,backup,reconciled:true};
};
const result=await withLock(lock,()=>action==="deploy" ? deploy(adapter,target,assessment) : action==="rollback" ? rollback(adapter,target,process.argv.includes("--queues-clear")) : reconcile());
console.log(JSON.stringify({ok:true,action,...result}));
