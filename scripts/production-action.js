import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { parse as parseEnv } from "dotenv";
import { deploy, inspectDeployment, reconcile as reconcileProduction, rollback } from "./production-flow.js";
import { classifyDeploymentRisk } from "./deployment-risk.js";
import { artifactCompatibility as compareArtifact, hashTree, verifyReleaseEvidence } from "./release-evidence.js";
import { readDeploymentJob, validDeploymentJobId, writeDeploymentJob } from "./deployment-jobs.js";
import { quietSubprocess } from "./quiet-subprocess.js";
import { isBackupOnlyCheckout } from "./backup-checkpoint.js";
import { removeInstallDirectory, resolveInstallDirectory } from "./install-artifact.js";
import { processNodeVersion, processWorkingDirectory } from "./process-cwd.js";

const action = process.argv[2];
const option = name => { const i=process.argv.indexOf(name); return i<0 ? null : process.argv[i+1]; };
const simulationRoot = option("--simulate");
const jobId = option("--job-id");
const root = path.resolve(import.meta.dirname,"..");
const run = (command,args,cwd,env) => execFileSync(command,args,{cwd,env,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:8*1024*1024}).trim();
const target = option("--target") || (!simulationRoot && action === "deploy" ? run("git",["rev-parse","HEAD"],root) : null);
if (jobId && !validDeploymentJobId(jobId)) throw new Error("Ogiltigt driftsättnings-ID.");
if (!["status","deploy","rollback","reconcile"].includes(action) || !/^[a-f0-9]{40}$/.test(target || ""))
  throw new Error("Intern produktionskontroll kräver --target med fullständig 40-teckens Git-SHA.");
if (!simulationRoot && ["deploy","rollback","reconcile"].includes(action) &&
    (!process.stdin.isTTY || !process.stdout.isTTY))
  throw new Error("Driftsättning, rollback och avstämning kräver ett interaktivt lokalt terminalfönster.");
if (jobId && !simulationRoot)
  throw new Error("Webbaserade driftsättningsjobb är pausade.");
if (simulationRoot && action === "reconcile")
  throw new Error("Avstämning gäller bara en faktisk driftsättning.");
const head = run("git",["rev-parse","HEAD"],root);
if (!simulationRoot && ["deploy","status"].includes(action) && head !== target) throw new Error("Målrevisionen måste vara denna arbetskopias HEAD.");
if (!simulationRoot && ["deploy","rollback","reconcile"].includes(action) && run("git",["status","--porcelain=v1"],root))
  throw new Error("Utvecklingsarbetskopian har ocommittade ändringar.");

async function confirmLocalOperator({ from, to, risk, migrations, verification, backup }) {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error("Driftsättning kräver ett interaktivt lokalt terminalfönster.");
  console.log("\nDriftsättningskontroll klar:");
  console.log(`  Produktion:  ${from}`);
  console.log(`  Målrevision: ${to}`);
  console.log(`  Risk:        ${risk.level}${risk.reasons.length ? ` (${risk.reasons.join("; ")})` : ""}`);
  console.log(`  Migreringar: ${migrations.length ? migrations.join(", ") : "inga"}`);
  console.log(`  Verifiering: återanvänd ${verification.verifiedAt}; tester, backuptester och bygge ${verification.tests.result}/${verification.backupTests.result}/${verification.build.result}`);
  console.log(`  Artefakt:    SHA-256 ${verification.artifact.sha256}`);
  console.log(`  Backup:      ${risk.level === "extended" ? "ny komplett backup före kodbyte" : `ingen ny backup; lokal rollbackpunkt och ${backup.providers.join(" + ")} kontrollerade`}`);
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await prompt.question("Skriv DRIFTSÄTT för att fortsätta: ");
    if (answer.trim() !== "DRIFTSÄTT") throw new Error("Operatören avbröt driftsättningen.");
  } finally {
    prompt.close();
  }
}
async function confirmLocalAction({ heading, from, to, details, phrase }) {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error("Åtgärden kräver ett interaktivt lokalt terminalfönster.");
  console.log(`\n${heading}`);
  console.log(`  Aktuell revision: ${from}`);
  console.log(`  Målrevision:      ${to}`);
  for (const detail of details) console.log(`  ${detail}`);
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await prompt.question(`Skriv ${phrase} för att fortsätta: `);
    if (answer.trim() !== phrase) throw new Error("Operatören avbröt åtgärden.");
  } finally {
    prompt.close();
  }
}
async function confirmLocalRollback({ from, to, mode, backupRequired }) {
  return confirmLocalAction({ heading: "Manuell kodrollback – kontrollera revisionerna:", from, to,
    details: [
      `Läge: ${mode === "extended" ? "utökad risk" : "kod-only"}`,
      backupRequired ? "En ny komplett backup och datakontroll körs före kodbytet." : "Sparad verifierad byggkod återanvänds; ingen ny full backup skapas.",
      "Produktionsdata återställs aldrig av detta kommando.",
    ], phrase: "ROLLBACK" });
}
async function confirmLocalReconcile({ from, to, mode, backup, migrations = [] }) {
  return confirmLocalAction({ heading: "Avstämning – journalpost för redan aktiv kod:", from, to,
    details: [
      `Läge: ${mode === "extended" ? "utökad risk" : "kod-only"}`,
      `Migreringar: ${migrations.length ? migrations.join(", ") : "inga"}`,
      `Backup: ${backup || "ingen ny backup krävs för kod-only"}`,
      "Endast driftsättningsjournalen ändras; kod och produktionsdata lämnas orörda.",
    ], phrase: "AVSTÄM" });
}
const verifyLocalRelease = (revision, options = {}) =>
  verifyReleaseEvidence(root, revision, { requirePushed: true, ...options });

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
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const log=async step=>fs.appendFile(logFile,`${step}\n`);
  return {
    inspect:async()=>{if(state.inspectDelayMs)await wait(state.inspectDelayMs);return {revision:state.revision,active:state.active,clean:state.clean,correctDirectory:true,ancestor:state.ancestor,pushed:state.pushed,canonicalContainsProduction:state.canonicalContainsProduction!==false};},
    verifyRelease:async revision=>state.evidence || (state.evidenceValid === false
      ? { valid:false, reason:state.evidenceReason || "Simulerat verifieringsunderlag saknas.", revision }
      : { valid:true, revision, verifiedAt:new Date().toISOString(), artifact:{sha256:"a".repeat(64),files:[]},
          artifactDirectory:resolved, environment:{platform:process.platform,architecture:process.arch,nodeMajor:Number(process.versions.node.split(".")[0])} }),
    isAncestor:async()=>state.ancestor !== false,
    assessRisk:async()=>state.risk || {level:"normal",reasons:[]},
    artifactCompatibility:async evidence=>state.artifactCompatible === false
      ? {compatible:false,reasons:["Simulerad byggmiljö avviker från målmiljön."]}
      : {compatible:Boolean(evidence.valid),reasons:[]},
    checkDiskSpace:async()=>({ok:state.diskSpace !== false,problems:state.diskSpace === false ? ["Simulerat otillräckligt diskutrymme."] : [],availableBytes:8*1024*1024*1024,requiredBytes:256*1024*1024}),
    checkBackupProtection:async()=>{
      const providers=state.backupProviders||["drive","dropbox"];
      const localRollback=state.localRollback!==false;
      const ok=state.backupProtection!==false && localRollback && providers.includes("drive") && providers.includes("dropbox");
      return {ok,problems:ok?[]:["Simulerat otillräckligt backupskydd eller rollbackpunkt."],providers,localRollback};
    },
    migrationAssessment:async(from,to,files)=>assessment && assessment.from===from && assessment.to===to &&
      assessment.backwardCompatible===true && JSON.stringify(assessment.files)===JSON.stringify(files)
      ? {valid:true,...assessment} : null,
    migrations:async()=>state.migrations||[],
    completeBackup:async()=>{await log("backup:complete"); if(state.fail==="backup")throw new Error("Simulerat backupfel."); return state.nextBackup||"backup-simulated";},
    verifyBackup:async()=>{await log("backup:verify"); if(state.fail==="verify")throw new Error("Simulerat återställningsfel.");},
    migrate:async()=>{await log("db:migrate"); if(state.fail==="migrate")throw new Error("Simulerat migreringsfel.");},
    install:async(revision)=>{if(state.installDelayMs)await wait(state.installDelayMs);await log(`install:${revision}`); if(state.fail==="install")throw new Error("Simulerat installationsfel."); const rollbackArtifactDirectory=`rollback-artifact:${state.revision}`; state.revision=revision; return {rollbackArtifactDirectory};},
    recover:async(revision)=>{await log(`recover:${revision}`); state.revision=revision; state.active=true;},
    restart:async()=>{await log("restart"); state.active=true;},
    verifyRunning:async revision=>{await log("verify:service,web,api,db"); if(state.fail==="health"||state.revision!==revision)throw new Error("Simulerad driftkontroll misslyckades.");},
    record:async entry=>{await log("record"); state.lastDeployment=entry; await fs.writeFile(stateFile,JSON.stringify(state,null,2));},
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
  const deploymentRollbackRoot=path.join(prod,".local/deployment-rollbacks");
  let previousArtifactDirectory=null;
  const service=()=>{
    const raw=run("systemctl",["--user","show","matrik.service","-p","ActiveState","-p","MainPID","-p","WorkingDirectory","--no-pager"],root);
    return Object.fromEntries(raw.split("\n").map(line=>line.split(/=(.*)/s).slice(0,2)));
  };
  async function productionNodeEnvironment(pid) {
    if(!Number.isSafeInteger(pid) || pid<=0)return {nodeMajor:null,nodeVersion:null};
    try {
      const version=processNodeVersion(pid);
      const match=/^v(\d+)\./.exec(version);
      return match ? {nodeMajor:Number(match[1]),nodeVersion:version} : {nodeMajor:null,nodeVersion:null};
    } catch { return {nodeMajor:null,nodeVersion:null}; }
  }
  async function productionEntries() {
    const contents=(await fs.readFile(logFile,"utf8").catch(error=>{if(error.code==="ENOENT")return "";throw error;})).trim();
    return contents ? contents.split("\n").map(line=>JSON.parse(line)) : [];
  }
  let lastBackupTimings = {};
  async function lastDeployment() {
    const entries=await productionEntries();
    return [...entries].reverse().find(item=>item.to===run("git",["rev-parse","HEAD"],prod)) || entries.at(-1) || null;
  }
  async function verifyRollbackArtifact(directory,from,to,allowExtended=false) {
    const rootStat=await fs.lstat(deploymentRollbackRoot);
    const suppliedStat=await fs.lstat(directory);
    if(!rootStat.isDirectory() || rootStat.isSymbolicLink() || (rootStat.mode & 0o077)!==0 ||
        !suppliedStat.isDirectory() || suppliedStat.isSymbolicLink())
      throw new Error("Privat kodrollbackartefakt har osäker katalogtyp eller behörighet.");
    const rollbackRoot=await fs.realpath(deploymentRollbackRoot);
    const artifactPath=await fs.realpath(directory);
    const relative=path.relative(rollbackRoot,artifactPath);
    if(!relative || relative.startsWith(`..${path.sep}`) || relative===".." || path.isAbsolute(relative))
      throw new Error("Kodrollbackartefakten ligger utanför den privata återställningskatalogen.");
    const parent=path.dirname(artifactPath);
    const parentStat=await fs.lstat(parent);
    const metadataPath=path.join(parent,"metadata.json");
    const metadataStat=await fs.lstat(metadataPath);
    if(!parentStat.isDirectory() || parentStat.isSymbolicLink() || (parentStat.mode & 0o077)!==0 ||
        !metadataStat.isFile() || metadataStat.isSymbolicLink() || (metadataStat.mode & 0o077)!==0)
      throw new Error("Kodrollbackens katalog eller metadatafil har osäkra behörigheter.");
    const metadata=JSON.parse(await fs.readFile(metadataPath,"utf8"));
    const supportedMode=metadata.mode==="code-only" || allowExtended && metadata.mode==="extended";
    if(metadata.from!==from || metadata.to!==to || !supportedMode ||
        !/^[a-f0-9]{64}$/.test(metadata.previousDistSha256 || "") ||
        !/^[a-f0-9]{64}$/.test(metadata.artifactSha256 || "") ||
        (await hashTree(artifactPath)).sha256!==metadata.previousDistSha256)
      throw new Error("Sparad byggartefakt kan inte verifieras för exakt rollbackrevision.");
    return { ...metadata, directory:artifactPath };
  }
  async function findRollbackArtifact(from,to) {
    const rootStat=await fs.lstat(deploymentRollbackRoot).catch(error=>{if(error.code==="ENOENT")return null;throw error;});
    if(!rootStat)return null;
    if(!rootStat.isDirectory() || rootStat.isSymbolicLink() || (rootStat.mode & 0o077)!==0)
      throw new Error("Privat kodrollbackkatalog saknas eller har osäkra rättigheter.");
    const rollbackRoot=await fs.realpath(deploymentRollbackRoot);
    const candidates=[];
    for(const entry of await fs.readdir(rollbackRoot,{withFileTypes:true})) {
      if(entry.isSymbolicLink())throw new Error("Kodrollbackkatalogen innehåller en symbolisk länk.");
      if(!entry.isDirectory())continue;
      const directory=path.join(rollbackRoot,entry.name);
      const directoryStat=await fs.lstat(directory);
      if((directoryStat.mode & 0o077)!==0)throw new Error("Kodrollbackartefakten har osäkra katalogrättigheter.");
      const metadataPath=path.join(directory,"metadata.json");
      const metadataStat=await fs.lstat(metadataPath).catch(error=>{if(error.code==="ENOENT")return null;throw error;});
      if(!metadataStat)continue;
      if(!metadataStat.isFile() || metadataStat.isSymbolicLink() || (metadataStat.mode & 0o077)!==0)
        throw new Error("Kodrollbackens metadatafil har osäkra filrättigheter.");
      const metadata=JSON.parse(await fs.readFile(metadataPath,"utf8"));
      if(metadata.from!==from || metadata.to!==to)continue;
      const artifactDirectory=path.join(directory,"previous-dist");
      candidates.push(await verifyRollbackArtifact(artifactDirectory,from,to,true));
    }
    if(candidates.length>1)throw new Error("Flera kodrollbackartefakter matchar samma revisionspar.");
    return candidates[0] || null;
  }
  async function treeBytes(directory, { skipLinks = false } = {}) {
    let total = 0;
    const visit = async current => {
      for (const entry of await fs.readdir(current,{withFileTypes:true})) {
        const file=path.join(current,entry.name);
        if(entry.isSymbolicLink()) { if(skipLinks)continue; throw new Error("Katalogen innehåller en symbolisk länk."); }
        if(entry.isDirectory())await visit(file);
        else if(entry.isFile())total+=(await fs.stat(file)).size;
        else throw new Error("Katalogen innehåller en filtyp som inte stöds.");
      }
    };
    await visit(directory);
    return total;
  }
  async function checkDiskSpace(evidence) {
    const problems=[];
    try {
      if(!evidence?.valid || !evidence.artifact?.files)throw new Error("Verifierad byggartefakt saknas.");
      const disk=await fs.statfs(prod);
      const availableBytes=Number(disk.bavail)*Number(disk.bsize);
      const candidateBytes=evidence.artifact.files.reduce((sum,file)=>sum+Number(file.bytes||0),0);
      const previousDistBytes=await treeBytes(path.join(prod,"dist"));
      let requiredBytes=previousDistBytes+candidateBytes+256*1024*1024;
      const previousLock=crypto.createHash("sha256").update(run("git",["show",`${before}:package-lock.json`],prod)).digest("hex");
      const nextLock=crypto.createHash("sha256").update(run("git",["show",`${target}:package-lock.json`],prod)).digest("hex");
      if(previousLock!==nextLock) {
        const modules=await treeBytes(path.join(prod,"node_modules"),{skipLinks:true}).catch(()=>0);
        requiredBytes+=Math.max(modules,1024*1024*1024);
      }
      if(!Number.isFinite(availableBytes) || availableBytes<requiredBytes)
        problems.push(`Produktionsdisken har ${Math.max(0,Math.floor(availableBytes/1024/1024))} MiB ledigt; minst ${Math.ceil(requiredBytes/1024/1024)} MiB krävs.`);
      return {ok:problems.length===0,problems,availableBytes,requiredBytes};
    } catch(error) {
      return {ok:false,problems:[`Diskutrymme kunde inte verifieras: ${safeErrorMessage(error)}`]};
    }
  }
  async function checkBackupProtection() {
    const problems=[];
    const currentRevision=run("git",["rev-parse","HEAD"],prod);
    const entries=await productionEntries();
    let deployment=[...entries].reverse().find(item=>item.to===currentRevision);
    if (!deployment) {
      const latest=entries.at(-1);
      if (latest?.to && ["deploy","rollback"].includes(latest.kind)) {
        let ancestor=false, changedFiles=[];
        try {
          ancestor=run("git",["merge-base",latest.to,currentRevision],prod)===latest.to;
          changedFiles=run("git",["diff","--name-only","--no-renames",latest.to,currentRevision],prod).split("\n").filter(Boolean);
        } catch { /* An unverifiable history is not a valid checkpoint. */ }
        if (isBackupOnlyCheckout({journalRevision:latest.to,currentRevision,ancestor,changedFiles})) deployment=latest;
      }
    }
    const checkpoint=deployment?.backup ? deployment : [...entries].reverse().find(item=>item.backup);
    let localRollback=false;
    let localBackupAt=null;
    if (!deployment || deployment.mode==="extended" && !deployment.backup || !checkpoint?.backup) {
      problems.push("Aktuell produktionsrevision saknar en journalrefererad lokal återställningspunkt.");
    } else {
      try {
        const backup=await fs.realpath(checkpoint.backup);
        const rootPath=await fs.realpath(backupRoot);
        if(path.relative(rootPath,backup).startsWith(".."))throw new Error("outside backup root");
        const manifest=JSON.parse(await fs.readFile(path.join(backup,"manifest.json"),"utf8"));
        const marker=JSON.parse(await fs.readFile(path.join(backup,".matrik-deployment-hold"),"utf8"));
        const created=Date.parse(manifest.createdAt || "");
        localBackupAt=manifest.createdAt || null;
        const markerIsAncestor=marker.target && run("git",["merge-base",marker.target,currentRevision],prod)===marker.target;
        if(!manifest.stateFingerprints || !markerIsAncestor || !["deploy","rollback"].includes(marker.action) ||
            !Number.isFinite(created) || created>Date.now() || Date.now()-created>7*24*60*60*1000)
          throw new Error("invalid or stale rollback point");
        localRollback=true;
      } catch {
        problems.push("Den journalrefererade lokala återställningspunkten saknas, är gammal eller kan inte verifieras.");
      }
    }
    const targetsFile=env.MATRIK_OFFSITE_TARGETS_FILE;
    let providers=[];
    if(!targetsFile) problems.push("Status för båda externa backupmålen saknas.");
    else {
      try {
        const targets=JSON.parse(await fs.readFile(targetsFile,"utf8"));
        const names=new Set();
        const repositories=new Set();
        const statusByTarget=new Map();
        for(const targetInfo of targets) {
          if(!/^[a-z][a-z0-9-]{0,31}$/.test(targetInfo.name) || names.has(targetInfo.name) || repositories.has(targetInfo.repository))
            throw new Error("invalid target set");
          names.add(targetInfo.name); repositories.add(targetInfo.repository);
          const status=JSON.parse(await fs.readFile(targetInfo.statusFile,"utf8"));
          const age=(value,maximum)=>{
            const at=Date.parse(value || "");
            return Number.isFinite(at) && at<=Date.now() && Date.now()-at<=maximum;
          };
          if(!age(status.lastOperational,48*60*60*1000)) problems.push(`Operativ extern backup är för gammal eller saknas för ${targetInfo.name}.`);
          if(!age(status.lastEditorial,8*24*60*60*1000)) problems.push(`Redaktionell extern backup är för gammal eller saknas för ${targetInfo.name}.`);
          if(env.MATRIK_MONITOR_CHECKS_ENABLED==="1") {
            if(!age(status.lastFullCheck,8*24*60*60*1000)) problems.push(`Extern integritetskontroll är för gammal eller saknas för ${targetInfo.name}.`);
            if(!age(status.lastRestoreTest,35*24*60*60*1000)) problems.push(`Externt återställningsprov är för gammalt eller saknas för ${targetInfo.name}.`);
          }
          statusByTarget.set(targetInfo.name,status);
        }
        if(targets.length!==2)problems.push("Exakt två oberoende externa backupmål krävs.");
        if(!names.has("drive") || !names.has("dropbox"))problems.push("Både Google Drive och Dropbox måste ha egna backupmål.");
        providers=[...names];
      } catch {
        problems.push("Status för båda externa backupmålen är ogiltig eller otillgänglig.");
      }
    }
    return {ok:problems.length===0,problems,providers,localRollback,localBackupAt};
  }
  return {
    backupRoot:async()=>backupRoot,
    isAncestor:async(ancestor,revision)=>{
      try{return run("git",["merge-base",ancestor,revision],prod)===ancestor;}catch{return false;}
    },
    verifyRollbackArtifact,
    findRollbackArtifact,
    refreshRemote:async()=>{
      await subprocess("git",["fetch","origin","--no-tags"],root,process.env);
      await subprocess("git",["fetch","origin","--no-tags"],prod,process.env);
    },
    inspect:async()=>{
      const current=service();
      const revision=run("git",["rev-parse","HEAD"],prod);
      const pid=Number(current.MainPID);
      const processDir=processWorkingDirectory(pid);
      const processNode=await productionNodeEnvironment(pid);
      const ancestor=run("git",["merge-base",revision,target],root)===revision;
      const pushed=Boolean(run("git",["for-each-ref","--contains",target,"--format=%(refname)","refs/remotes/origin"],root));
      let canonicalContainsProduction=false;
      try { canonicalContainsProduction=run("git",["merge-base","--is-ancestor",revision,"refs/remotes/origin/codex/matrik-development"],root) === ""; }
      catch { canonicalContainsProduction=false; }
      return {revision,active:current.ActiveState==="active",clean:!run("git",["status","--porcelain=v1"],prod),
        correctDirectory:current.WorkingDirectory===prod && processDir===prod,ancestor,pushed,canonicalContainsProduction,
        environment:{platform:process.platform,architecture:process.arch,...processNode}};
    },
    verifyRelease:revision=>verifyLocalRelease(revision,{allowHistorical:action==="reconcile"}),
    verifyInstalledArtifact:async(revision,evidence)=>{
      if(run("git",["rev-parse","HEAD"],prod)!==revision)throw new Error("Produktions-HEAD stämmer inte med den verifierade målrevisionen.");
      const installed=await fs.realpath(path.join(prod,"dist"));
      const verified=await fs.realpath(path.join(evidence.artifactDirectory,"dist"));
      if((await hashTree(installed)).sha256!==(await hashTree(verified)).sha256)
        throw new Error("Installerad produktionsbyggnad stämmer inte med verifierad artefakt.");
    },
    assessRisk:async(from,to)=>{
      const files=run("git",["diff","--name-only",from,to],root).split("\n").filter(Boolean);
      const diff=run("git",["diff","--unified=0",from,to],root);
      return classifyDeploymentRisk(files,diff);
    },
    artifactCompatibility:async (evidence,targetEnvironment)=>compareArtifact(evidence,targetEnvironment),
    checkDiskSpace,
    checkBackupProtection,
    migrationAssessment:async(from,to,files)=>{
      if(!assessment || assessment.from!==from || assessment.to!==to || assessment.backwardCompatible!==true ||
        JSON.stringify(assessment.files)!==JSON.stringify(files)) return {valid:false};
      return {valid:true, ...assessment};
    },
    migrations:async(from,to)=>{
      const lines=run("git",["diff","--name-status",from,to,"--","migrations"],root).split("\n").filter(Boolean);
      if(lines.some(line=>!line.startsWith("A\t"))) throw new Error("Ändrade eller borttagna migreringar kräver manuell driftsättningsplan.");
      return lines.map(line=>line.slice(2));
    },
    verifyAppliedMigrations:async files=>{
      const expected=files.map(file=>{
        const name=path.posix.basename(file);
        if(!/^\d{3}_[a-z0-9_]+\.sql$/.test(name))throw new Error("Migreringsnamn har ett ogiltigt format.");
        return name;
      }).sort();
      if(!expected.length)return true;
      const list=expected.map(name=>`'${name}'`).join(",");
      const query=`SELECT name FROM schema_migrations WHERE name = ANY (ARRAY[${list}]) ORDER BY name`;
      const actual=run("docker",["exec",runtime.MATRIK_PG_CONTAINER,"psql","-U",runtime.MATRIK_PG_OWNER_ROLE||"matrik_owner",
        "-d",runtime.MATRIK_PG_DB||"matrik","-At","-c",query],prod).split("\n").filter(Boolean);
      return JSON.stringify(actual)===JSON.stringify(expected);
    },
    testFull:async()=>subprocess("npm",["run","test:full"],root,process.env),
    build:async()=>subprocess("npm",["run","build"],root,process.env),
    completeBackup:async()=>{
      const previous=new Set(await fs.readdir(backupRoot).catch(()=>[]));
      // Export and verify the local point once. The protected two-target step
      // below performs the only external uploads and restore checks.
      const exportStarted=performance.now();
      const output=await quietSubprocess("python3",["scripts/backup-local-runner.py","--include-editorial"],
        {cwd:prod,env,captureStdout:true});
      const exportElapsedMs=Math.round(performance.now()-exportStarted);
      const added=(await fs.readdir(backupRoot,{withFileTypes:true}))
        .filter(entry=>entry.isDirectory() && /^\d{4}-\d{2}-\d{2}T/.test(entry.name) && !previous.has(entry.name))
        .map(entry=>entry.name).sort();
      if(added.length!==1) throw new Error("En unik ny backup kunde inte identifieras.");
      const backup=path.join(backupRoot,added[0]);
      const manifest=JSON.parse(await fs.readFile(path.join(backup,"manifest.json")));
      if(!manifest.includesEditorial || !manifest.stateFingerprints) throw new Error("Backupen saknar komplett redaktionellt underlag eller återställningsavtryck.");
      const markerAction=action==="rollback"?"rollback":"deploy";
      await fs.writeFile(path.join(backup,".matrik-deployment-hold"),
        JSON.stringify({action:markerAction,target,at:new Date().toISOString()}),{mode:0o600});
      lastBackupTimings={export:parseBackupTimings(output).export??exportElapsedMs,targets:{}};
      return backup;
    },
    verifyBackup:async backup=>{
      await quietSubprocess(process.execPath,["scripts/verify-backup.js","--backup-dir",backup],{cwd:prod,env});
      if (env.MATRIK_DEPLOY_OFFSITE_REQUIRED === "1") {
        const dual=Boolean(env.MATRIK_OFFSITE_TARGETS_FILE);
        let output="";
        try {
          output=await quietSubprocess("python3",dual
            ? [path.join(root,"scripts/backup-multi.py"),"--protect-deployment","--backup-dir",backup]
            : [path.join(root,"scripts/backup-offsite.py"),"backup","--protect-deployment","--backup-dir",backup],
            {cwd:root,env,captureStdout:true});
        } catch(error) {
          lastBackupTimings={...lastBackupTimings,targets:parseBackupTimings(error.stdout).targets||{}};
          throw error;
        }
        lastBackupTimings={...lastBackupTimings,targets:parseBackupTimings(output).targets||{}};
        return {targets:lastBackupTimings.targets};
      }
      const markerAction=action==="rollback"?"rollback":"deploy";
      await fs.writeFile(path.join(backup,".matrik-deployment-hold"),JSON.stringify({action:markerAction,target,at:new Date().toISOString()}),{mode:0o600});
      return {};
    },
    backupTimings:()=>lastBackupTimings,
    verifyBackupContents:async backup=>quietSubprocess(process.execPath,["scripts/verify-backup.js","--backup-dir",backup],{cwd:prod,env}),
    migrate:async()=>subprocess(process.execPath,["scripts/migrate-db.js"],root,{...env,...provision}),
    install:async(revision,{artifactDirectory,artifact,rollbackArtifactDirectory,risk,allowExtendedRollback=false,onStep}={})=>{
      const current=service();
      if(current.ActiveState!=="active" || current.WorkingDirectory!==prod ||
          processWorkingDirectory(Number(current.MainPID))!==prod)throw new Error("Tjänsten ändrades före kodbyte.");
      if(run("git",["rev-parse","HEAD"],prod)!==before || run("git",["status","--porcelain=v1"],prod))
        throw new Error("Produktionsrevisionen eller arbetskopian ändrades före kodbyte.");
      if(run("git",["rev-parse",revision],prod)!==revision)throw new Error("Målrevisionen saknas på produktionsservern efter Git-hämtning.");
      let selectedArtifact=null;
      let rollbackMetadata=null;
      if(rollbackArtifactDirectory) {
        rollbackMetadata=await verifyRollbackArtifact(rollbackArtifactDirectory,revision,before,allowExtendedRollback);
        selectedArtifact=await resolveInstallDirectory({rollbackArtifactDirectory:rollbackMetadata.directory});
      } else if(artifactDirectory && artifact) {
        const artifactPath=await fs.realpath(artifactDirectory);
        const verified=await verifyLocalRelease(revision);
        if(!verified.valid || artifactPath!==await fs.realpath(verified.artifactDirectory) ||
            verified.artifact.sha256!==artifact.sha256)
          throw new Error("Byggartefakten ändrades eller saknar verifierarens signerade attestering.");
        selectedArtifact=await resolveInstallDirectory({artifactDirectory});
      } else throw new Error("Verifierad byggartefakt saknas.");
      const previousLock=crypto.createHash("sha256").update(run("git",["show",`${before}:package-lock.json`],prod)).digest("hex");
      const nextLock=crypto.createHash("sha256").update(run("git",["show",`${revision}:package-lock.json`],prod)).digest("hex");
      let rollbackDirectory=null;
      if(!rollbackArtifactDirectory) {
        const rollbackName=`${revision}-${jobId || crypto.randomUUID()}`;
        rollbackDirectory=path.join(deploymentRollbackRoot,rollbackName);
        await fs.mkdir(deploymentRollbackRoot,{recursive:true,mode:0o700});
        const rollbackStat=await fs.lstat(deploymentRollbackRoot);
        if(!rollbackStat.isDirectory() || rollbackStat.isSymbolicLink() || (rollbackStat.mode & 0o077)!==0)
          throw new Error("Kodrollbackkatalogen är inte en privat vanlig katalog.");
        await fs.mkdir(rollbackDirectory,{mode:0o700});
        previousArtifactDirectory=path.join(rollbackDirectory,"previous-dist");
        await fs.cp(path.join(prod,"dist"),previousArtifactDirectory,{recursive:true,errorOnExist:true,force:false});
        const previousDistSha256=(await hashTree(previousArtifactDirectory)).sha256;
        await fs.writeFile(path.join(rollbackDirectory,"metadata.json"),`${JSON.stringify({from:before,to:revision,
          artifactSha256:artifact.sha256,previousDistSha256,mode:risk?.level==="normal"?"code-only":"extended",
          createdAt:new Date().toISOString()},null,2)}\n`,{mode:0o600});
      } else {
        const rollbackRoot=await fs.realpath(deploymentRollbackRoot);
        const currentRollbackDirectory=path.join(rollbackRoot,`${before}-rollback-${jobId || crypto.randomUUID()}`);
        await fs.mkdir(currentRollbackDirectory,{mode:0o700});
        previousArtifactDirectory=path.join(currentRollbackDirectory,"previous-dist");
        await fs.cp(path.join(prod,"dist"),previousArtifactDirectory,{recursive:true,errorOnExist:true,force:false});
        const previousDistSha256=(await hashTree(previousArtifactDirectory)).sha256;
        await fs.writeFile(path.join(currentRollbackDirectory,"metadata.json"),`${JSON.stringify({from:before,to:revision,
          artifactSha256:rollbackMetadata.artifactSha256,previousDistSha256,mode:rollbackMetadata.mode,
          createdAt:new Date().toISOString()},null,2)}\n`,{mode:0o600});
      }
      let stageStarted=performance.now();
      await onStep?.({name:"stop-service",state:"running",startedAt:new Date().toISOString()});
      await subprocess("systemctl",["--user","stop","matrik.service"],prod,process.env);
      await onStep?.({name:"stop-service",state:"completed",elapsedMs:Math.round(performance.now()-stageStarted)});
      stageStarted=performance.now();
      await subprocess("git",["checkout","--detach",revision],prod,process.env);
      if(previousLock!==nextLock)await subprocess("npm",["ci"],prod,env);
      await removeInstallDirectory(path.join(prod,"dist"));
      await fs.cp(selectedArtifact,path.join(prod,"dist"),{recursive:true,errorOnExist:true,force:false});
      await onStep?.({name:"install-code",state:"completed",elapsedMs:Math.round(performance.now()-stageStarted)});
      return {previousArtifactDirectory,rollbackArtifactDirectory:previousArtifactDirectory};
    },
    recover:async(revision,{safeCodeRollback=false,rollbackArtifactDirectory=null}={})=>{
      const installedRevision=run("git",["rev-parse","HEAD"],prod);
      if(service().ActiveState==="active") {
        if(installedRevision===revision)return;
        if(!safeCodeRollback)throw new Error("Automatisk kodåtergång avbruten eftersom den nya tjänsten kan ha tagit emot skrivningar.");
        if(installedRevision!==target)throw new Error("Produktionsrevisionen ändrades efter kodbytet.");
        await subprocess("systemctl",["--user","stop","matrik.service"],prod,process.env);
      }
      await subprocess("git",["checkout","--detach",revision],prod,process.env);
      const artifactPath=rollbackArtifactDirectory || previousArtifactDirectory;
      if(!artifactPath)throw new Error("Tidigare verifierad webbbyggnad saknas för kodrollback.");
      const currentDist=path.join(prod,"dist");
      await removeInstallDirectory(currentDist);
      await fs.cp(artifactPath,currentDist,{recursive:true,errorOnExist:true,force:false});
      const restoreLock=crypto.createHash("sha256").update(run("git",["show",`${revision}:package-lock.json`],prod)).digest("hex");
      const installedLock=crypto.createHash("sha256").update(run("git",["show",`${installedRevision}:package-lock.json`],prod)).digest("hex");
      if(restoreLock!==installedLock)
        await subprocess("npm",["ci"],prod,env);
      await subprocess("systemctl",["--user","start","matrik.service"],prod,process.env);
      const current=service();
      if(current.ActiveState!=="active" || run("git",["rev-parse","HEAD"],prod)!==revision)
        throw new Error("Tidigare revision kunde inte återstartas.");
    },
    restart:async()=>subprocess("systemctl",["--user","start","matrik.service"],prod,process.env),
    verifyRunning:async revision=>{
      const current=service();
      if(current.ActiveState!=="active" || current.WorkingDirectory!==prod ||
          processWorkingDirectory(Number(current.MainPID))!==prod || run("git",["rev-parse","HEAD"],prod)!==revision)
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
    lastDeployment,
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
const assessmentPath=option("--migration-assessment") || process.env.MATRIK_MIGRATION_ASSESSMENT || null;
let assessment = null;
if (assessmentPath) {
  const file = path.resolve(assessmentPath);
  if (!simulationRoot) {
    const info = await fs.lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o077) !== 0 || info.uid !== process.getuid())
      throw new Error("Migreringsbedömningen måste vara en privat vanlig fil som ägs av operatören.");
  }
  assessment = JSON.parse(await fs.readFile(file,"utf8"));
}
async function updateJob(event) {
  const safeEvent={...event,at:new Date().toISOString()};
  if(!jobId) {
    console.log(JSON.stringify({type:"step",...safeEvent}));
    return;
  }
  const job=await readDeploymentJob(jobId);
  if(job.target!==target)throw new Error("Driftsättningsstatusens revision stämmer inte med körningen.");
  const steps=[...(job.steps||[])];
  const existing=[...steps].reverse().findIndex(item=>item.name===event.name && item.state==="running");
  if(event.state!=="running" && existing>=0) {
    const index=steps.length-1-existing;
    steps[index]={...steps[index],...safeEvent};
  } else steps.push(safeEvent);
  await writeDeploymentJob({...job,steps,currentStep:event.name,updatedAt:safeEvent.at,
    elapsedMs:job.startedAt?Date.now()-Date.parse(job.startedAt):null});
}

function safeErrorMessage(error) {
  const message=String(error?.message||"Driftsättningen misslyckades.");
  return message.length>240?`${message.slice(0,237)}…`:message;
}

function parseBackupTimings(output) {
  for (const line of String(output || "").split("\n").reverse()) {
    const json = line.startsWith("Matrik backup timings: ")
      ? line.slice("Matrik backup timings: ".length) : line;
    try {
      const report = JSON.parse(json);
      const source = report?.timingsMs;
      if (!source || typeof source !== "object") continue;
      const safeMilliseconds = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
      const result = {};
      for (const key of ["export", "localVerification"]) {
        const value = safeMilliseconds(source[key]);
        if (value !== null) result[key] = value;
      }
      let targets = source.targets && typeof source.targets === "object" ? source.targets : null;
      if (!targets && ["upload", "restore", "database"].some(key => safeMilliseconds(source[key]) !== null))
        targets = { offsite: source };
      if (targets) result.targets = Object.fromEntries(Object.entries(targets).map(([name, value]) => {
        const timing = {};
        for (const key of ["elapsedMs", "reuseCheck", "staging", "upload", "repositoryCheck", "restore", "files", "database"]) {
          const milliseconds = safeMilliseconds(value?.[key]);
          if (milliseconds !== null) timing[key] = milliseconds;
        }
        return [name, timing];
      }));
      return result;
    } catch { /* Ignore non-JSON progress lines; never forward provider diagnostics. */ }
  }
  return {};
}

async function main() {
  if(action==="status") {
    if(simulationRoot)throw new Error("Statuskontroll får inte använda simuleringsadapter.");
    const readiness=await inspectDeployment(adapter,target);
    const evidence=readiness.evidence;
    console.log(JSON.stringify({
      target,
      production:{revision:readiness.release.revision,active:readiness.release.active,clean:readiness.release.clean,
        correctDirectory:readiness.release.correctDirectory,ancestor:readiness.release.ancestor,pushed:readiness.release.pushed,
        canonicalContainsProduction:readiness.release.canonicalContainsProduction ?? null},
      verification:{valid:evidence.valid,reason:evidence.reason||null,verifiedAt:evidence.verifiedAt||null,
        tests:evidence.tests?{result:evidence.tests.result,elapsedMs:evidence.tests.elapsedMs}:null,
        backupTests:evidence.backupTests?{result:evidence.backupTests.result,elapsedMs:evidence.backupTests.elapsedMs}:null,
        build:evidence.build?{result:evidence.build.result,elapsedMs:evidence.build.elapsedMs}:null,
        artifactSha256:evidence.artifact?.sha256||null,artifactFiles:evidence.artifact?.files?.length||0},
      risk:readiness.risk,migrations:readiness.migrations,backup:readiness.backup,
      compatibility:readiness.compatibility,blockers:readiness.blockers,ready:readiness.ready,
      disk:readiness.disk,
    }));
    return;
  }
  if(jobId) {
    const job=await readDeploymentJob(jobId);
    if(job.target!==target || job.status!=="queued")throw new Error("Driftsättningsjobbet saknas eller har redan startats.");
    await writeDeploymentJob({...job,status:"running",startedAt:new Date().toISOString(),updatedAt:new Date().toISOString(),currentStep:"Startar kontroller",steps:[]});
  }
  const started=performance.now();
  try {
    const result=await withLock(lock,async()=>{
      if(["deploy","reconcile"].includes(action) && adapter.refreshRemote) {
        const remoteStart=performance.now();
        if(action==="deploy")await updateJob({name:"refresh-origin",state:"running",startedAt:new Date().toISOString()});
        await adapter.refreshRemote();
        if(action==="deploy")await updateJob({name:"refresh-origin",state:"completed",elapsedMs:Math.round(performance.now()-remoteStart)});
      }
      return action==="deploy" ? deploy(adapter,target,assessment,{onStep:updateJob,
        confirm:simulationRoot ? null : confirmLocalOperator}) :
        action==="rollback" ? rollback(adapter,target,process.argv.includes("--queues-clear"),
          {confirm:simulationRoot ? async()=>{} : confirmLocalRollback}) :
        reconcileProduction(adapter,{target,from:option("--from"),backupPath:option("--backup-dir"),
          confirm:confirmLocalReconcile});
    });
    if(jobId) {
      const job=await readDeploymentJob(jobId);
      await writeDeploymentJob({...job,status:"completed",currentStep:"Klart",completedAt:new Date().toISOString(),
        updatedAt:new Date().toISOString(),elapsedMs:Math.round(performance.now()-started),result:{from:result.from,to:result.to,
          mode:result.mode||null,backup:Boolean(result.backup),migrations:result.migrations||[],risk:result.risk||null,
          backupTimings:result.backupTimings||null,
          totalMs:Math.round(performance.now()-started)}});
    }
    console.log(JSON.stringify({ok:true,action,...result}));
  } catch(error) {
    if(jobId) {
      const job=await readDeploymentJob(jobId).catch(()=>null);
      if(job)await writeDeploymentJob({...job,status:"failed",currentStep:"Misslyckades",error:safeErrorMessage(error),
        updatedAt:new Date().toISOString(),completedAt:new Date().toISOString(),elapsedMs:Math.round(performance.now()-started)});
    }
    throw error;
  }
}

main().catch(error=>{console.error(safeErrorMessage(error));process.exitCode=1;});
