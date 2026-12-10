import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { chooseLocalBackups, planLocalRetention } from "../scripts/backup-retention-plan.js";

test("en operativ och en redaktionell punkt behålls trots upprepade körningar", () => {
  const rows = [
    {name:"2026-12-10T12-00-00-000Z",directory:"/backups/latest",editorial:false,verified:true,hold:false},
    {name:"2026-12-10T11-00-00-000Z",directory:"/backups/editorial",editorial:true,verified:true,hold:false},
    {name:"2026-12-10T10-00-00-000Z",directory:"/backups/deployment",editorial:true,verified:true,hold:true},
    {name:"2026-12-10T09-00-00-000Z",directory:"/backups/journal",editorial:false,verified:true,hold:false},
    {name:"2026-12-10T08-00-00-000Z",directory:"/backups/old",editorial:false,verified:true,hold:false},
    {name:"2026-12-10T07-00-00-000Z",directory:"/backups/incomplete",editorial:false,verified:false,hold:false},
  ];
  const plan=chooseLocalBackups(rows,["/backups/journal"]);
  assert.deepEqual(plan.filter(x=>x.keep).map(x=>x.directory).sort(),
    ["/backups/latest","/backups/editorial","/backups/deployment","/backups/journal","/backups/incomplete"].sort());
  assert.deepEqual(plan.filter(x=>!x.keep).map(x=>x.directory),["/backups/old"]);
});

test("en väntande extern uppladdning skyddas i lokal gallringsplan", async () => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"matrik-retention-"));
  try {
    const names=["2026-12-10T10-00-00-000Z","2026-12-10T11-00-00-000Z"];
    for (const name of names) {
      const directory=path.join(root,name);
      await fs.mkdir(directory);
      await fs.writeFile(path.join(directory,"manifest.json"),JSON.stringify({
        stateFingerprints:{db:"hash"},counts:{recipes:1},
        files:{"database.dump":"hash","files.tar.gz":"hash"},
      }));
    }
    await fs.writeFile(path.join(root,".matrik-multi-pending.json"),JSON.stringify({
      dropbox:path.join(root,names[0]),
    }));
    const plan=await planLocalRetention(root,path.join(root,"missing-journal"));
    assert.deepEqual(plan.filter(item=>item.keep).map(item=>item.name).sort(),names);
  } finally {
    await fs.rm(root,{recursive:true,force:true});
  }
});
