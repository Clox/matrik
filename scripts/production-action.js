import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { parse as parseEnv } from "dotenv";
import { deploy, inspectDeployment, rollback } from "./production-flow.js";
import { classifyDeploymentRisk } from "./deployment-risk.js";
import { artifactCompatibility as compareArtifact, hashTree } from "./release-evidence.js";
import { assertImmutableTree, verifyReleaseAttestation } from "./deployment-security.js";
import { readDeploymentJob, validDeploymentJobId, writeDeploymentJob } from "./deployment-jobs.js";
import { verifyAuthorityApproval } from "./deployment-authority.js";

const action = process.argv[2];
const option = name => { const i=process.argv.indexOf(name); return i<0 ? null : process.argv[i+1]; };
const target = option("--target");
const simulationRoot = option("--simulate");
const jobId = option("--job-id");
if (jobId && !validDeploymentJobId(jobId)) throw new Error("Ogiltigt driftsättnings-ID.");
if (!["status","deploy","rollback","reconcile"].includes(action) || !/^[a-f0-9]{40}$/.test(target || ""))
  throw new Error("Intern produktionskontroll kräver --target med fullständig 40-teckens Git-SHA.");
if (!simulationRoot && action !== "status")
  throw new Error("Direkt produktionsändring är avstängd. Använd npm run prod:deploy för att skapa en begäran; endast den root-skyddade installationskomponenten får byta produktionskod.");
if (action !== "status" && !simulationRoot && (option("--confirm") !== target || process.env.MATRIK_PRODUCTION_ACTION !== `${action}:${target}`))
  throw new Error("Produktionsåtgärd kräver exakt --confirm och MATRIK_PRODUCTION_ACTION=åtgärd:revision efter uttrycklig beställning.");
const run = (command,args,cwd,env) => execFileSync(command,args,{cwd,env,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:8*1024*1024}).trim();
const root = path.resolve(import.meta.dirname,"..");
let authorityApproval = null;
if (action !== "status" && !simulationRoot) {
  if (action !== "deploy") throw new Error("Den här åtgärden saknar en separat signerad behörighetsväg och är blockerad.");
  const approvalDirectory = "/run/matrik-deployer";
  const keyDirectory = "/etc/matrik-deployer";
  const approvalPath = "/run/matrik-deployer/approval.json";
  const publicKeyPath = "/etc/matrik-deployer/approval-public.pem";
  const approvalDirectoryStat = await fs.lstat(approvalDirectory).catch(() => null);
  const keyDirectoryStat = await fs.lstat(keyDirectory).catch(() => null);
  if (!approvalDirectoryStat?.isDirectory() || approvalDirectoryStat.isSymbolicLink() ||
      approvalDirectoryStat.uid !== process.getuid?.() || (approvalDirectoryStat.mode & 0o777) !== 0o700 ||
      !keyDirectoryStat?.isDirectory() || keyDirectoryStat.isSymbolicLink() || keyDirectoryStat.uid !== 0 ||
      (keyDirectoryStat.mode & 0o022) !== 0)
    throw new Error("Driftauktoritetens privata kataloger saknas eller har osäker ägare och rättigheter.");
  let approvalStat;
  let publicKeyStat;
  try {
    approvalStat = await fs.lstat(approvalPath);
    publicKeyStat = await fs.lstat(publicKeyPath);
  } catch {
    throw new Error("Separat rootinstallerad driftauktoritet och ett engångsgodkännande från Oscar krävs.");
  }
  if (!approvalStat.isFile() || approvalStat.isSymbolicLink() || (approvalStat.mode & 0o777) !== 0o600 ||
      (typeof process.getuid === "function" && approvalStat.uid !== process.getuid()) ||
      !publicKeyStat.isFile() || publicKeyStat.isSymbolicLink() || publicKeyStat.uid !== 0 ||
      (publicKeyStat.mode & 0o022) !== 0)
    throw new Error("Operatörsgodkännande eller verifieringsnyckel har osäker ägare eller rättigheter.");
  const record = JSON.parse(await fs.readFile(approvalPath, "utf8"));
  const publicKey = crypto.createPublicKey(await fs.readFile(publicKeyPath));
  const checked = verifyAuthorityApproval(record, publicKey, { action, revision: target });
  if (!checked.valid || Date.parse(checked.payload?.expiresAt || "") <= Date.now())
    throw new Error(checked.reason || "Operatörsgodkännandet har gått ut.");
  authorityApproval = checked.payload;
  await fs.unlink(approvalPath);
}
const head = run("git",["rev-parse","HEAD"],root);
if (!simulationRoot && ["deploy","status"].includes(action) && head !== target) throw new Error("Målrevisionen måste vara denna arbetskopias HEAD.");
if (!simulationRoot && action === "deploy" && run("git",["status","--porcelain=v1"],root)) throw new Error("Utvecklingsarbetskopian har ocommittade ändringar.");

async function verifyProtectedRelease(revision, approval = null) {
  const releaseDirectory = path.join("/var/lib/matrik-deployer/releases", revision);
  const attestationPath = path.join(releaseDirectory, "attestation.json");
  const artifactDirectory = path.join(releaseDirectory, "artifact");
  const publicKeyPath = "/etc/matrik-deployer/release-public.pem";
  try {
    const verifierEntries = (await fs.readFile("/etc/passwd", "utf8")).split("\n")
      .map((line) => line.split(":"))
      .filter((fields) => fields[0] === "matrik-verify");
    if (verifierEntries.length !== 1 || !/^[1-9]\d*$/.test(verifierEntries[0][2] || ""))
      return { valid: false, reason: "Den separata verifieraridentiteten kunde inte identifieras." };
    const verifierUid = Number(verifierEntries[0][2]);
    if (!Number.isSafeInteger(verifierUid) || verifierUid === process.getuid?.())
      return { valid: false, reason: "Verifieraren och deployern måste ha olika Linux-identiteter." };
    const protectedDirectory = await fs.lstat("/etc/matrik-deployer");
    if (!protectedDirectory.isDirectory() || protectedDirectory.isSymbolicLink() || protectedDirectory.uid !== 0 ||
        (protectedDirectory.mode & 0o022) !== 0)
      return { valid: false, reason: "Driftkonfigurationen måste vara rootägd och skrivskyddad för andra konton." };
    const releaseStat = await fs.lstat(releaseDirectory);
    const attestationStat = await fs.lstat(attestationPath);
    const artifactStat = await fs.lstat(artifactDirectory);
    const keyStat = await fs.lstat(publicKeyPath);
    const immutable = (stat, expectedType) => stat[expectedType]() && !stat.isSymbolicLink() &&
      (stat.mode & 0o222) === 0 && stat.uid === verifierUid && stat.uid !== process.getuid?.();
    if (!immutable(releaseStat, "isDirectory") || !immutable(attestationStat, "isFile") ||
        !immutable(artifactStat, "isDirectory") || !keyStat.isFile() || keyStat.isSymbolicLink() ||
        keyStat.uid !== 0 || (keyStat.mode & 0o022) !== 0)
      return { valid: false, reason: "Signerad release eller verifieringsnyckel har osäker ägare eller rättigheter." };
    const record = JSON.parse(await fs.readFile(attestationPath, "utf8"));
    const publicKey = crypto.createPublicKey(await fs.readFile(publicKeyPath));
    const checked = verifyReleaseAttestation(record, publicKey, { revision });
    if (!checked.valid) return { valid: false, reason: checked.reason };
    await assertImmutableTree(artifactDirectory, { expectedOwnerUid: verifierUid, ancestorLevels: 3 });
    const artifact = await hashTree(artifactDirectory);
    if (artifact.sha256 !== checked.payload.artifact.sha256 ||
        JSON.stringify(artifact.files) !== JSON.stringify(checked.payload.artifact.files))
      return { valid: false, reason: "Byggartefakten matchar inte verifierarens signerade attestering." };
    const attestationSha256 = crypto.createHash("sha256").update(JSON.stringify(record)).digest("hex");
    if (approval && (approval.revision !== revision || approval.action !== "deploy" ||
        approval.artifactSha256 !== artifact.sha256 || approval.sourceTreeSha256 !== checked.payload.sourceTreeSha256 ||
        approval.attestationSha256 !== attestationSha256))
      return { valid: false, reason: "Operatörsgodkännandet gäller en annan revision, attestering eller byggartefakt." };
    return { valid: true, reason: null, revision, verifiedAt: checked.payload.verifiedAt,
      tests: checked.payload.tests, backupTests: checked.payload.backupTests, build: checked.payload.build,
      environment: checked.payload.environment, artifact: checked.payload.artifact,
      artifactDirectory, attestationSha256, sourceTreeSha256: checked.payload.sourceTreeSha256 };
  } catch (error) {
    if (error.code === "ENOENT") return { valid: false, reason: "Betrodd signerad verifieringsrelease saknas." };
    return { valid: false, reason: "Signerad verifieringsrelease kunde inte läsas." };
  }
}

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
    inspect:async()=>{if(state.inspectDelayMs)await wait(state.inspectDelayMs);return {revision:state.revision,active:state.active,clean:state.clean,correctDirectory:true,ancestor:state.ancestor,pushed:state.pushed};},
    verifyRelease:async revision=>state.evidence || (state.evidenceValid === false
      ? { valid:false, reason:state.evidenceReason || "Simulerat verifieringsunderlag saknas.", revision }
      : { valid:true, revision, verifiedAt:new Date().toISOString(), artifact:{sha256:"a".repeat(64),files:[]},
          artifactDirectory:resolved, environment:{platform:process.platform,architecture:process.arch,nodeMajor:Number(process.versions.node.split(".")[0])} }),
    assessRisk:async()=>state.risk || {level:"normal",reasons:[]},
    artifactCompatibility:async evidence=>state.artifactCompatible === false
      ? {compatible:false,reasons:["Simulerad byggmiljö avviker från målmiljön."]}
      : {compatible:Boolean(evidence.valid),reasons:[]},
    checkDiskSpace:async()=>({ok:state.diskSpace !== false,problems:state.diskSpace === false ? ["Simulerat otillräckligt diskutrymme."] : [],availableBytes:8*1024*1024*1024,requiredBytes:256*1024*1024}),
    checkBackupProtection:async()=>({ok:state.backupProtection !== false,
      problems:state.backupProtection === false ? ["Simulerat otillräckligt backupskydd."] : [],
      providers:["drive","dropbox"],localRollback:true}),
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
      const executable=await fs.realpath(`/proc/${pid}/exe`);
      const version=run(executable,["--version"],prod);
      const match=/^v(\d+)\./.exec(version);
      return match ? {nodeMajor:Number(match[1]),nodeVersion:version} : {nodeMajor:null,nodeVersion:null};
    } catch { return {nodeMajor:null,nodeVersion:null}; }
  }
  async function productionEntries() {
    const contents=(await fs.readFile(logFile,"utf8").catch(error=>{if(error.code==="ENOENT")return "";throw error;})).trim();
    return contents ? contents.split("\n").map(line=>JSON.parse(line)) : [];
  }
  async function lastDeployment() {
    const entries=await productionEntries();
    return [...entries].reverse().find(item=>item.to===run("git",["rev-parse","HEAD"],prod)) || entries.at(-1) || null;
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
    const deployment=[...entries].reverse().find(item=>item.to===currentRevision);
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
    refreshRemote:async()=>{
      await subprocess("git",["fetch","origin","--no-tags"],root,process.env);
      await subprocess("git",["fetch","origin","--no-tags"],prod,process.env);
    },
    inspect:async()=>{
      const current=service();
      const revision=run("git",["rev-parse","HEAD"],prod);
      const pid=Number(current.MainPID);
      const processDir=pid>0 ? await fs.realpath(`/proc/${pid}/cwd`).catch(()=>null) : null;
      const processNode=await productionNodeEnvironment(pid);
      const ancestor=run("git",["merge-base",revision,target],root)===revision;
      const pushed=Boolean(run("git",["for-each-ref","--contains",target,"--format=%(refname)","refs/remotes/origin"],root));
      return {revision,active:current.ActiveState==="active",clean:!run("git",["status","--porcelain=v1"],prod),
        correctDirectory:current.WorkingDirectory===prod && processDir===prod,ancestor,pushed,
        environment:{platform:process.platform,architecture:process.arch,...processNode}};
    },
    verifyRelease:revision=>verifyProtectedRelease(revision,authorityApproval),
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
    install:async(revision,{artifactDirectory,artifact,rollbackArtifactDirectory,risk,allowExtendedRollback=false,onStep}={})=>{
      const current=service();
      if(current.ActiveState!=="active" || current.WorkingDirectory!==prod ||
          await fs.realpath(`/proc/${current.MainPID}/cwd`).catch(()=>null)!==prod)throw new Error("Tjänsten ändrades före kodbyte.");
      if(run("git",["rev-parse","HEAD"],prod)!==before || run("git",["status","--porcelain=v1"],prod))
        throw new Error("Produktionsrevisionen eller arbetskopian ändrades före kodbyte.");
      if(run("git",["rev-parse",revision],prod)!==revision)throw new Error("Målrevisionen saknas på produktionsservern efter Git-hämtning.");
      let selectedArtifact=artifactDirectory;
      if(rollbackArtifactDirectory) {
        const rollbackRoot=await fs.realpath(deploymentRollbackRoot);
        const rollbackPath=await fs.realpath(rollbackArtifactDirectory);
        if(path.relative(rollbackRoot,rollbackPath).startsWith(".."))throw new Error("Kodrollbackartefakten ligger utanför den privata återställningskatalogen.");
        const metadata=JSON.parse(await fs.readFile(path.join(path.dirname(rollbackPath),"metadata.json"),"utf8"));
        const supportedRollbackMode=metadata.mode==="code-only" || allowExtendedRollback && metadata.mode==="extended";
        if(metadata.from!==revision || metadata.to!==before || !supportedRollbackMode)
          throw new Error("Tidigare byggartefakt kan inte kopplas till en kompatibel kodrollback.");
        selectedArtifact=rollbackPath;
      } else if(artifactDirectory && artifact) {
        const artifactPath=await fs.realpath(artifactDirectory);
        const verified=await verifyProtectedRelease(revision,authorityApproval);
        if(!verified.valid || artifactPath!==await fs.realpath(verified.artifactDirectory) ||
            verified.artifact.sha256!==artifact.sha256)
          throw new Error("Byggartefakten ändrades eller saknar verifierarens signerade attestering.");
      } else throw new Error("Verifierad byggartefakt saknas.");
      const previousLock=crypto.createHash("sha256").update(run("git",["show",`${before}:package-lock.json`],prod)).digest("hex");
      const nextLock=crypto.createHash("sha256").update(run("git",["show",`${revision}:package-lock.json`],prod)).digest("hex");
      let rollbackDirectory=null;
      if(!rollbackArtifactDirectory) {
        const rollbackName=`${revision}-${jobId || crypto.randomUUID()}`;
        rollbackDirectory=path.join(deploymentRollbackRoot,rollbackName);
        await fs.mkdir(deploymentRollbackRoot,{recursive:true,mode:0o700});
        const rollbackStat=await fs.lstat(deploymentRollbackRoot);
        if(!rollbackStat.isDirectory() || rollbackStat.isSymbolicLink())throw new Error("Kodrollbackkatalogen är inte en privat vanlig katalog.");
        await fs.mkdir(rollbackDirectory,{mode:0o700});
        previousArtifactDirectory=path.join(rollbackDirectory,"previous-dist");
        await fs.cp(path.join(prod,"dist"),previousArtifactDirectory,{recursive:true,errorOnExist:true,force:false});
        await fs.writeFile(path.join(rollbackDirectory,"metadata.json"),`${JSON.stringify({from:before,to:revision,artifactSha256:artifact.sha256,mode:risk?.level==="normal"?"code-only":"extended",createdAt:new Date().toISOString()},null,2)}\n`,{mode:0o600});
      }
      let stageStarted=performance.now();
      await onStep?.({name:"stop-service",state:"running",startedAt:new Date().toISOString()});
      await subprocess("systemctl",["--user","stop","matrik.service"],prod,process.env);
      await onStep?.({name:"stop-service",state:"completed",elapsedMs:Math.round(performance.now()-stageStarted)});
      stageStarted=performance.now();
      await subprocess("git",["checkout","--detach",revision],prod,process.env);
      if(previousLock!==nextLock)await subprocess("npm",["ci"],prod,env);
      await fs.rm(path.join(prod,"dist"),{recursive:true,force:true});
      await fs.cp(selectedArtifact,path.join(prod,"dist"),{recursive:true,errorOnExist:true,force:false});
      await onStep?.({name:"install-code",state:"completed",elapsedMs:Math.round(performance.now()-stageStarted)});
      if(rollbackArtifactDirectory) {
        const currentRollbackDirectory=path.join(deploymentRollbackRoot,`${revision}-rollback-${jobId || crypto.randomUUID()}`);
        await fs.mkdir(currentRollbackDirectory,{mode:0o700});
        const currentArtifact=path.join(currentRollbackDirectory,"previous-dist");
        await fs.cp(path.join(prod,"dist"),currentArtifact,{recursive:true,errorOnExist:true,force:false});
        await fs.writeFile(path.join(currentRollbackDirectory,"metadata.json"),`${JSON.stringify({from:revision,to:before,mode:"code-only",createdAt:new Date().toISOString()},null,2)}\n`,{mode:0o600});
        return {rollbackArtifactDirectory:currentArtifact};
      }
      return {previousArtifactDirectory,rollbackArtifactDirectory:previousArtifactDirectory};
    },
    recover:async(revision,{safeCodeRollback=false,rollbackArtifactDirectory=null}={})=>{
      if(service().ActiveState==="active") {
        const currentRevision=run("git",["rev-parse","HEAD"],prod);
        if(currentRevision===revision)return;
        if(!safeCodeRollback)throw new Error("Automatisk kodåtergång avbruten eftersom den nya tjänsten kan ha tagit emot skrivningar.");
        if(currentRevision!==target)throw new Error("Produktionsrevisionen ändrades efter kodbytet.");
        await subprocess("systemctl",["--user","stop","matrik.service"],prod,process.env);
      }
      await subprocess("git",["checkout","--detach",revision],prod,process.env);
      const artifactPath=rollbackArtifactDirectory || previousArtifactDirectory;
      if(!artifactPath)throw new Error("Tidigare verifierad webbbyggnad saknas för kodrollback.");
      const currentDist=path.join(prod,"dist");
      await fs.rm(currentDist,{recursive:true,force:true});
      await fs.cp(artifactPath,currentDist,{recursive:true,errorOnExist:true,force:false});
      const oldLock=crypto.createHash("sha256").update(run("git",["show",`${revision}:package-lock.json`],prod)).digest("hex");
      const previousLock=crypto.createHash("sha256").update(run("git",["show",`${before}:package-lock.json`],prod)).digest("hex");
      if(oldLock!==previousLock)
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

async function main() {
  if(action==="status") {
    if(simulationRoot)throw new Error("Statuskontroll får inte använda simuleringsadapter.");
    const readiness=await inspectDeployment(adapter,target);
    const evidence=readiness.evidence;
    console.log(JSON.stringify({
      target,
      production:{revision:readiness.release.revision,active:readiness.release.active,clean:readiness.release.clean,
        correctDirectory:readiness.release.correctDirectory,ancestor:readiness.release.ancestor,pushed:readiness.release.pushed},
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
      if(action==="deploy" && adapter.refreshRemote) {
        const remoteStart=performance.now();
        await updateJob({name:"refresh-origin",state:"running",startedAt:new Date().toISOString()});
        await adapter.refreshRemote();
        await updateJob({name:"refresh-origin",state:"completed",elapsedMs:Math.round(performance.now()-remoteStart)});
      }
      return action==="deploy" ? deploy(adapter,target,assessment,{onStep:updateJob}) :
        action==="rollback" ? rollback(adapter,target,process.argv.includes("--queues-clear")) : reconcile();
    });
    if(jobId) {
      const job=await readDeploymentJob(jobId);
      await writeDeploymentJob({...job,status:"completed",currentStep:"Klart",completedAt:new Date().toISOString(),
        updatedAt:new Date().toISOString(),elapsedMs:Math.round(performance.now()-started),result:{from:result.from,to:result.to,
          mode:result.mode||null,backup:Boolean(result.backup),migrations:result.migrations||[],risk:result.risk||null,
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
