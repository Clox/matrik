import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const root=path.resolve(import.meta.dirname,"..");
const old="a".repeat(40), next="b".repeat(40);
async function call(action,dir,target,extra=[]) {
  const child=spawn(process.execPath,["scripts/production-action.js",action,"--target",target,"--simulate",dir,...extra],{cwd:root,env:process.env,stdio:["ignore","pipe","pipe"]});
  let output="";
  for(const stream of [child.stdout,child.stderr])stream.on("data",part=>{output+=part;});
  const code=await new Promise(resolve=>child.on("close",resolve));
  return {code,output};
}
test("isolerad driftsättningssimulering kontrollerar grindar, backup och säker rollback", async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"matrik-deploy-test-"));
  try {
    await fs.writeFile(path.join(dir,".matrik-simulation"),"");
    const stateFile=path.join(dir,"state.json");
    const state={revision:old,active:true,clean:true,ancestor:true,pushed:true,migrations:[],sameData:true};
    await fs.writeFile(stateFile,JSON.stringify(state));
    const blocked=await call("deploy",dir,next,["--migration-assessment",path.join(dir,"missing.json")]);
    assert.notEqual(blocked.code,0);
    assert.equal(JSON.parse(await fs.readFile(stateFile)).revision,old);
    state.migrations=["migrations/999_additive.sql"];
    await fs.writeFile(stateFile,JSON.stringify(state));
    const unreviewed=await call("deploy",dir,next);
    assert.notEqual(unreviewed.code,0);
    assert.equal(JSON.parse(await fs.readFile(stateFile)).revision,old);
    state.migrations=[];
    state.fail="verify";
    await fs.writeFile(stateFile,JSON.stringify(state));
    const badRestore=await call("deploy",dir,next);
    assert.notEqual(badRestore.code,0);
    assert.equal(JSON.parse(await fs.readFile(stateFile)).revision,old);
    state.fail="install";
    await fs.writeFile(stateFile,JSON.stringify(state));
    const recovered=await call("deploy",dir,next);
    assert.notEqual(recovered.code,0);
    assert.equal(JSON.parse(await fs.readFile(stateFile)).revision,old);
    assert.match(await fs.readFile(path.join(dir,"operations.log"),"utf8"),/recover:aaaa/);
    delete state.fail;
    await fs.writeFile(stateFile,JSON.stringify(state));
    await fs.rm(path.join(dir,"operations.log"));
    const deployed=await call("deploy",dir,next);
    assert.equal(deployed.code,0,deployed.output);
    assert.equal(JSON.parse(await fs.readFile(stateFile)).revision,next);
    const steps=(await fs.readFile(path.join(dir,"operations.log"),"utf8")).trim().split("\n");
    assert.deepEqual(steps,["test:full","build","backup:complete","backup:verify",`install:${next}`,"restart","verify:service,web,api,db","record"]);
    const changed=JSON.parse(await fs.readFile(stateFile));
    changed.sameData=false;
    await fs.writeFile(stateFile,JSON.stringify(changed));
    const refused=await call("rollback",dir,old,["--queues-clear"]);
    assert.notEqual(refused.code,0);
    assert.equal(JSON.parse(await fs.readFile(stateFile)).revision,next);
    changed.sameData=true;
    await fs.writeFile(stateFile,JSON.stringify(changed));
    const rolled=await call("rollback",dir,old,["--queues-clear"]);
    assert.equal(rolled.code,0,rolled.output);
    assert.equal(JSON.parse(await fs.readFile(stateFile)).revision,old);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test("simulering avvisar katalog utan temporär markör", async()=>{
  const attempt=await call("deploy",root,next);
  assert.notEqual(attempt.code,0);
  assert.match(attempt.output,/Simulering kräver markerad katalog/);
});

test("simulering avvisar symboliska länkar i tempkatalogen", async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"matrik-deploy-link-"));
  try {
    await fs.writeFile(path.join(dir,".matrik-simulation"),"");
    await fs.writeFile(path.join(dir,"real-state.json"),JSON.stringify({revision:old,active:true,clean:true,ancestor:true,pushed:true}));
    await fs.symlink(path.join(dir,"real-state.json"),path.join(dir,"state.json"));
    const attempt=await call("deploy",dir,next);
    assert.notEqual(attempt.code,0);
    assert.match(attempt.output,/Simuleringsstatus måste vara en vanlig fil/);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});
