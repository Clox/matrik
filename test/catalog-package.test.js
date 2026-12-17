import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { exportPackage, verifyPackage } from "../scripts/catalog-package.js";

const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const root = path.resolve(import.meta.dirname,"..");
test("komplett redaktionellt paket exporteras, verifieras och importeras utan privata data", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),"matrik-package-test-"));
  try {
    const published = path.join(dir,"published-source");
    const editorial = path.join(dir,"editorial-source");
    await fs.mkdir(path.join(published,"images"),{recursive:true});
    await fs.mkdir(path.join(editorial,"images"),{recursive:true});
    const image = Buffer.from("published-image");
    const name = sha(image);
    await fs.writeFile(path.join(published,"images",name),image);
    await fs.writeFile(path.join(published,"catalog.json"),JSON.stringify({catalog:{recipes:[{id:"M001",name:"Testrätt",servings:4,ingredients:[{ingredientId:"1",name:"Salt",quantity:1,unit:"tsk"}],imageId:"x"}],ingredientOptions:[]},imageIndex:{"M001:base":{filename:name,mimeType:"image/png",etag:name}}}));
    const workbook = Buffer.from("PK synthetic workbook for integrity test");
    const original = Buffer.from("editorial-original");
    await fs.writeFile(path.join(editorial,"recipes.xlsx"),workbook);
    await fs.writeFile(path.join(editorial,"images","drive-1"),original);
    await fs.writeFile(path.join(editorial,"manifest.json"),JSON.stringify({files:[{id:"drive-1",mimeType:"image/png",md5Checksum:crypto.createHash("md5").update(original).digest("hex") }]}));
    const bundle = path.join(dir,"bundle");
    await exportPackage({destination:bundle,published,editorialSource:editorial});
    await verifyPackage(bundle);
    const home = path.join(dir,"dev-home");
    const child = spawn(process.execPath,["scripts/catalog-sync.js",bundle],{cwd:root,env:{...process.env,MATRIK_DEV_HOME:home},stdio:["ignore","pipe","pipe"]});
    let output="";
    child.stderr.on("data",part=>{output+=part;});
    assert.equal(await new Promise(resolve=>child.on("close",resolve)),0,output);
    assert.deepEqual(await fs.readFile(path.join(home,"published/editorial/recipes.xlsx")),workbook);
    assert.deepEqual(await fs.readFile(path.join(home,"published/editorial/images/drive-1")),original);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(home,"published/manifest.json"))).missingEditorialData,[]);
    await fs.writeFile(path.join(bundle,"editorial/images/drive-1"),"tampered");
    await assert.rejects(verifyPackage(bundle),/skadad/);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});
