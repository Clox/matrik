import assert from "node:assert/strict";
import test from "node:test";
import { chooseLocalBackups } from "../scripts/backup-retention-plan.js";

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
