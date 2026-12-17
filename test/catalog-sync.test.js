import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
async function command(home, source, extra = {}) {
  const child = spawn(process.execPath, ["scripts/catalog-sync.js", source], {
    cwd:root, env:{ ...process.env, MATRIK_DEV_HOME:home, ...extra }, stdio:["ignore","pipe","pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", part => { output += part; });
  const code = await new Promise(resolve => child.on("close", resolve));
  return { code, output };
}

test("autentiserad kataloguppdatering återupptar bilder och bevarar tidigare katalog vid fel", async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-catalog-test-"));
  const fixture = path.join(home, "fixture");
  const initial = Buffer.from("old-image");
  const initialName = sha(initial);
  await fs.mkdir(path.join(fixture,"images"), { recursive:true });
  await fs.writeFile(path.join(fixture,"images",initialName),initial);
  const validRecipe = id => ({id, name:"Test " + id, servings:4, ingredients:[{ingredientId:"1",name:"Salt",quantity:1,unit:"tsk"}], imageId:id});
  const oldCatalog = { recipes:[{...validRecipe("M001"),imageId:"old"}], ingredientOptions:[] };
  await fs.writeFile(path.join(fixture,"catalog.json"),JSON.stringify({catalog:oldCatalog,imageIndex:{"M001:base":{filename:initialName,mimeType:"image/png",etag:initialName}}}));
  try {
    assert.equal((await command(home,fixture)).code,0);
    const before = await fs.readFile(path.join(home,"published/catalog.json"));
    const images = { M001:initial, M002:Buffer.from("new-image-2"), M003:Buffer.from("new-image-3") };
    const catalog = { recipes:Object.keys(images).map(validRecipe), ingredientOptions:[] };
    let fail = true;
    const transferred = { M001:0, M002:0, M003:0 };
    const checked = { M001:0, M002:0, M003:0 };
    const server = http.createServer((req,res) => {
      if (req.headers.cookie !== "test-session=valid") { res.writeHead(401).end(); return; }
      if (req.url === "/api/catalog") { res.setHeader("Content-Type","application/json"); res.end(JSON.stringify(catalog)); return; }
      const id = /^\/api\/recipes\/(M\d+)\/images\/base$/.exec(req.url)?.[1];
      if (!id || !images[id]) { res.writeHead(404).end(); return; }
      if (id === "M003" && fail) { res.writeHead(503).end(); return; }
      const etag = `"${sha(images[id])}"`;
      if (req.headers["if-none-match"] === etag) { checked[id]++; res.writeHead(304,{ETag:etag}).end(); return; }
      transferred[id]++;
      res.writeHead(200,{"Content-Type":"image/png",ETag:etag}).end(images[id]);
    });
    await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
    try {
      const url = `http://127.0.0.1:${server.address().port}`;
      const env = { MATRIK_CATALOG_ALLOW_LOCAL_HTTP:"1", MATRIK_CATALOG_COOKIE:"test-session=valid" };
      const failed = await command(home,url,env);
      assert.notEqual(failed.code,0);
      assert.deepEqual(await fs.readFile(path.join(home,"published/catalog.json")),before);
      assert.equal(transferred.M001,0);
      assert.equal(checked.M001,1);
      assert.equal(transferred.M002,1);
      fail = false;
      const finished = await command(home,url,env);
      assert.equal(finished.code,0,finished.output);
      assert.equal(transferred.M002,1);
      assert.equal(checked.M002,1);
      assert.equal(transferred.M003,1);
      const output = JSON.parse(await fs.readFile(path.join(home,"published/catalog.json")));
      assert.equal(output.catalog.recipes.length,3);
      const again = await command(home,url,env);
      assert.equal(again.code,0,again.output);
      assert.equal(transferred.M002,1);
      assert.equal(checked.M002,2);
    } finally { server.close(); }
  } finally { await fs.rm(home,{recursive:true,force:true}); }
});
