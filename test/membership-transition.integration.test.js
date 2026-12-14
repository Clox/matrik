import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import pg from 'pg';

// Real old/new servers and a private PostgreSQL schema. No production service,
// files, database or credentials are used.
test('isolated old server, staged migration, new server and data-preserving return', {skip: !process.env.MATRIK_TEST_DATABASE_URL || !process.env.MATRIK_MIGRATION_DATABASE_URL, timeout: 60000}, async () => {
  const url = new URL(process.env.MATRIK_MIGRATION_DATABASE_URL);
  assert.match(url.pathname, /^\/matrik_test_[a-f0-9]+$/);
  const schema = `transition_${crypto.randomUUID().replaceAll('-','')}`;
  const root = path.resolve(import.meta.dirname, '..');
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'matrik-transition-'));
  const oldRoot = path.join(temp,'old');
  const client = new pg.Client({connectionString:url.toString()});
  let child;
  const stop = async () => {
    if (!child) return;
    const processToStop = child; child = null;
    if (processToStop.exitCode === null) {
      processToStop.kill('SIGTERM');
      await new Promise(resolve => processToStop.once('close',resolve));
    }
  };
  try {
    await client.connect();
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}, public`);
    for (const name of ['001_households.sql','002_person_link_household.sql','003_login_methods.sql','004_account_language.sql','005_account_challenges.sql'])
      await client.query(await fs.readFile(new URL(`../migrations/${name}`, import.meta.url),'utf8'));
    await fs.mkdir(oldRoot);
    const source = execFileSync('git',['archive','--format=tar','4dee47c30b084cec1494a4db0c13e932c04fd034'],{cwd:root,maxBuffer:128*1024*1024});
    execFileSync('tar',['-xf','-','-C',oldRoot],{input:source});
    await fs.symlink(path.join(root,'node_modules'),path.join(oldRoot,'node_modules'));
    const portServer=net.createServer();
    await new Promise(resolve=>portServer.listen(0,'127.0.0.1',resolve));
    const port=portServer.address().port;
    await new Promise(resolve=>portServer.close(resolve));
    const isolatedUrl=new URL(url.toString());
    isolatedUrl.searchParams.set('options',`-c search_path=${schema},public`);
    const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!(/^(MATRIK_|GOOGLE_|PORT$)/.test(key))));
    Object.assign(env,{PORT:String(port),MATRIK_DATABASE_URL:isolatedUrl.toString(),MATRIK_INVITE_SECRET:'isolated-test-value-with-at-least-32-bytes',
      MATRIK_SESSION_FILE:path.join(temp,'sessions.json'),MATRIK_FAMILY_ACCESS_FILE:path.join(temp,'family.txt'),
      MATRIK_PUBLISHED_DIR:path.join(temp,'published'),MATRIK_IMAGE_CACHE_DIR:path.join(temp,'image-cache'),
      MATRIK_IMAGE_DISPLAY_FILE:path.join(temp,'images.json'),MATRIK_PRICES_FILE:path.join(temp,'prices.json'),
      MATRIK_PRICE_MEASURES_FILE:path.join(temp,'measures.json'),MATRIK_PUBLIC_ORIGIN:'',MATRIK_HTTPS_ORIGIN:''});
    const start = async cwd => {
      child=spawn(process.execPath,['server/index.js'],{cwd,env,stdio:'ignore'});
      for(let i=0;i<100;i++) {
        if(child.exitCode!==null) throw new Error('Isolerad testserver avslutades under start');
        try {if((await fetch(`http://127.0.0.1:${port}/api/status`,{signal:AbortSignal.timeout(300)})).ok)return;}catch{}
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      throw new Error('Isolerad testserver startade inte');
    };
    const [account,household,person]=Array.from({length:3},()=>crypto.randomUUID());
    await client.query("INSERT INTO accounts(id,display_name) VALUES($1,'Test')",[account]);
    await client.query("INSERT INTO households(id,name,created_by) VALUES($1,'Test',$2)",[household,account]);
    await client.query("INSERT INTO people(id,household_id,name,created_at) VALUES($1,$2,'Historik',now())",[person,household]);
    await client.query("INSERT INTO ratings(person_id,recipe_id,stars,updated_at) VALUES($1,'M001',5,now())",[person]);
    await start(oldRoot);
    await client.query(await fs.readFile(new URL('../migrations/006_membership_people.sql',import.meta.url),'utf8'));
    // Old application behaviour remains possible during phase one.
    await client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,'owner')",[crypto.randomUUID(),account,household]);
    assert.equal((await client.query('SELECT enabled FROM membership_person_enforcement')).rows[0].enabled,false);
    await stop();
    await start(root);
    assert.equal((await client.query('SELECT enabled FROM membership_person_enforcement')).rows[0].enabled,true);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM person_account_links')).rows[0].n,1);
    assert.equal((await client.query('SELECT stars FROM ratings WHERE person_id=$1',[person])).rows[0].stars,5);
    await stop();
    // Model an isolated manual return: preserve data and explicitly disable
    // the new enforcement before starting the previous binary.
    await client.query('UPDATE membership_person_enforcement SET enabled=false WHERE singleton');
    await start(oldRoot);
    assert.equal((await client.query('SELECT stars FROM ratings WHERE person_id=$1',[person])).rows[0].stars,5);
    await stop();
    await start(root);
    assert.equal((await client.query('SELECT enabled FROM membership_person_enforcement')).rows[0].enabled,true);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM person_account_links')).rows[0].n,1);
    assert.equal((await client.query('SELECT stars FROM ratings WHERE person_id=$1',[person])).rows[0].stars,5);
  } finally {
    await stop();
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(()=>{});
    await client.end().catch(()=>{});
    await fs.rm(temp,{recursive:true,force:true});
  }
});
