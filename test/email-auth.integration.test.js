import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const databaseUrl = process.env.MATRIK_TEST_DATABASE_URL;
test("isolated database: password, reset replay, Google linking and account preservation", { skip: !databaseUrl }, async () => {
  process.env.MATRIK_DATABASE_URL = databaseUrl;
  const { database, transaction } = await import("../server/db.js");
  const { passwordAccount, resetPassword, linkGoogle } = await import("../server/email-auth.js");
  const { accountByGoogle } = await import("../server/households.js");
  const argon2 = (await import("argon2")).default;
  const id = crypto.randomUUID();
  const email = `auth-${id}@example.invalid`;
  const oldPassword = crypto.randomBytes(24).toString("base64url");
  const newPassword = crypto.randomBytes(24).toString("base64url");
  const sub = `test-google-${id}`;
  const hash = await argon2.hash(oldPassword,{type:argon2.argon2id});
  try {
    await database().query("INSERT INTO accounts(id,email,email_verified_at,password_hash,test_account) VALUES($1,$2,now(),$3,true)",[id,email,hash]);
    assert.equal(await passwordAccount(email,oldPassword,"test-ip"),id);
    await assert.rejects(passwordAccount(email,"incorrect-password","test-ip"),{status:401});
    await linkGoogle(id,sub,email,true);
    assert.equal((await accountByGoogle(sub)).id,id);
    await assert.rejects(linkGoogle(crypto.randomUUID(),sub,email,true),{status:404});
    const secret=crypto.randomBytes(32).toString("base64url");
    const digest=crypto.createHash("sha256").update(secret).digest("hex");
    await database().query("INSERT INTO auth_tokens(digest,purpose,email,account_id,expires_at) VALUES($1,'reset',$2,$3,now()+interval '20 minutes')",[digest,email,id]);
    assert.equal(await resetPassword(secret,newPassword),id);
    await assert.rejects(resetPassword(secret,newPassword),{status:400});
    assert.equal(await passwordAccount(email,newPassword,"test-ip"),id);
    await assert.rejects(passwordAccount(email,oldPassword,"test-ip"),{status:401});
  } finally {
    await transaction(async (client) => {
      await client.query("DELETE FROM auth_tokens WHERE account_id=$1",[id]);
      await client.query("DELETE FROM accounts WHERE id=$1",[id]);
    });
    assert.equal((await database().query("SELECT count(*)::int AS count FROM accounts WHERE id=$1",[id])).rows[0].count,0);
  }
});


test("isolated database: pending registrations cannot reserve an address and verification is single-use", { skip: !databaseUrl }, async () => {
  process.env.MATRIK_DATABASE_URL = databaseUrl;
  const { database } = await import("../server/db.js");
  const { verifyEmail } = await import("../server/email-auth.js");
  const argon2 = (await import("argon2")).default;
  const email=`verify-${crypto.randomUUID()}@example.invalid`;
  const secrets=[crypto.randomBytes(32).toString("base64url"),crypto.randomBytes(32).toString("base64url")];
  const digests=secrets.map(v=>crypto.createHash("sha256").update(v).digest("hex"));
  const hash=await argon2.hash(crypto.randomBytes(24).toString("base64url"),{type:argon2.argon2id});
  try {
    for (const digest of digests) await database().query("INSERT INTO auth_tokens(digest,purpose,email,password_hash,expires_at) VALUES($1,'verify',$2,$3,now()+interval '30 minutes')",[digest,email,hash]);
    const results=await Promise.allSettled(secrets.map(secret=>verifyEmail(secret)));
    assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
    assert.equal(results.filter(result=>result.status==='rejected' && result.reason.status===409).length,1);
    const {rows}=await database().query("SELECT id,registered_at FROM accounts WHERE email=$1",[email]);
    assert.equal(rows.length,1);
    assert.equal(rows[0].registered_at,null);
    await assert.rejects(verifyEmail(secrets[results.findIndex(result=>result.status==='fulfilled')]),{status:400});
  } finally {
    await database().query("DELETE FROM auth_tokens WHERE email=$1",[email]);
    await database().query("DELETE FROM accounts WHERE email=$1",[email]);
  }
});

test("isolated HTTP: password session, CSRF, registration step and household isolation", { skip: !databaseUrl }, async () => {
  process.env.MATRIK_DATABASE_URL = databaseUrl;
  const { database, transaction } = await import("../server/db.js");
  const argon2 = (await import("argon2")).default;
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { spawn } = await import("node:child_process");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"matrik-auth-http-"));
  const ids=[crypto.randomUUID(),crypto.randomUUID()];
  const emails=ids.map(id=>`auth-${id}@example.invalid`);
  const passwords=ids.map(()=>crypto.randomBytes(24).toString("base64url"));
  const port=41761;
  const origin=`http://127.0.0.1:${port}`;
  let child, householdId;
  try {
    for (let i=0;i<2;i++) await database().query("INSERT INTO accounts(id,email,email_verified_at,password_hash,test_account) VALUES($1,$2,now(),$3,true)",
      [ids[i],emails[i],await argon2.hash(passwords[i],{type:argon2.argon2id})]);
    fs.writeFileSync(path.join(dir,"family.txt"),ids.map(id=>`sub:${id}`).join("\n"),{mode:0o600});
    child=spawn(process.execPath,["server/index.js"],{cwd:path.resolve(import.meta.dirname,".."),
      env:{...process.env,MATRIK_DATABASE_URL:databaseUrl,MATRIK_FAMILY_ACCESS_FILE:path.join(dir,"family.txt"),
        MATRIK_SESSION_FILE:path.join(dir,"sessions.json"),PORT:String(port),MATRIK_PUBLIC_ORIGIN:"",MATRIK_HTTPS_ORIGIN:""},stdio:"ignore"});
    for(let i=0;i<50;i++) {
      try { const r=await fetch(`${origin}/api/status`); if(r.ok) break; } catch {}
      await new Promise(resolve=>setTimeout(resolve,100));
      if(i===49) throw new Error("Testservern startade inte.");
    }
    async function login(i) {
      const response=await fetch(`${origin}/auth/email/login`,{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body:JSON.stringify({email:emails[i],password:passwords[i]})});
      assert.equal(response.status,200);
      const cookie=response.headers.getSetCookie().filter(v=>v.startsWith("matrik_session=")).at(-1)?.split(";")[0];
      assert.ok(cookie);
      const status=await fetch(`${origin}/api/status`,{headers:{Cookie:cookie}});
      const value=await status.json();
      assert.equal(value.accountId,ids[i]);
      assert.equal(value.needsRegistration,true);
      return {cookie,csrf:value.csrf};
    }
    const first=await login(0);
    const languageHeaders={Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf};
    const invalidLanguage=await fetch(`${origin}/api/account/language`,{method:"PATCH",headers:languageHeaders,body:JSON.stringify({language:"de"})});
    assert.equal(invalidLanguage.status,422);
    const savedLanguage=await fetch(`${origin}/api/account/language`,{method:"PATCH",headers:languageHeaders,body:JSON.stringify({language:"es"})});
    assert.equal(savedLanguage.status,200);
    assert.equal((await savedLanguage.json()).language,"es");
    assert.equal((await (await fetch(`${origin}/api/status`,{headers:{Cookie:first.cookie}})).json()).language,"es");
    const wrongCsrf=await fetch(`${origin}/api/account/register`,{method:"POST",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({displayName:"Test A"})});
    assert.equal(wrongCsrf.status,403);
    const registered=await fetch(`${origin}/api/account/register`,{method:"POST",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf},body:JSON.stringify({displayName:"Test A"})});
    assert.equal(registered.status,200);
    const lastMethod=await fetch(`${origin}/api/account/login-methods/password`,{method:"DELETE",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf},body:JSON.stringify({currentPassword:passwords[0]})});
    assert.equal(lastMethod.status,409);
    const legacySub=`test-google-${ids[0]}`;
    await database().query("UPDATE accounts SET google_sub=$2 WHERE id=$1",[ids[0],legacySub]);
    const legacyCookie=crypto.randomBytes(32).toString("hex");
    const legacyHash=crypto.createHash("sha256").update(legacyCookie).digest("hex");
    const sessionFile=path.join(dir,"sessions.json");
    const sessions=JSON.parse(fs.readFileSync(sessionFile,"utf8"));
    sessions[legacyHash]={accountId:legacySub,email:emails[0],emailVerified:true,expires:Date.now()+60_000};
    fs.writeFileSync(sessionFile,JSON.stringify(sessions),{mode:0o600});
    const legacyStatus=await fetch(`${origin}/api/status`,{headers:{Cookie:`matrik_session=${legacyCookie}`}});
    assert.equal((await legacyStatus.json()).accountId,ids[0]);
    const wrongRemoval=await fetch(`${origin}/api/account/login-methods/google`,{method:"DELETE",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf},body:JSON.stringify({currentPassword:"incorrect"})});
    assert.equal(wrongRemoval.status,401);
    const removed=await fetch(`${origin}/api/account/login-methods/google`,{method:"DELETE",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf},body:JSON.stringify({currentPassword:passwords[0]})});
    assert.equal(removed.status,200);
    const created=await fetch(`${origin}/api/households`,{method:"POST",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf},body:JSON.stringify({name:"Isolated test household"})});
    assert.equal(created.status,201);
    householdId=(await created.json()).id;
    const second=await login(1);
    assert.equal((await (await fetch(`${origin}/api/status`,{headers:{Cookie:second.cookie}})).json()).language,null);
    const secondRegister=await fetch(`${origin}/api/account/register`,{method:"POST",headers:{Cookie:second.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":second.csrf},body:JSON.stringify({displayName:"Test B"})});
    assert.equal(secondRegister.status,200);
    const denied=await fetch(`${origin}/api/households/${householdId}/people`,{headers:{Cookie:second.cookie}});
    assert.equal(denied.status,403);
  } finally {
    child?.kill();
    await transaction(async client=>{
      if(householdId) {
        await client.query("DELETE FROM household_plans WHERE household_id=$1",[householdId]);
        await client.query("DELETE FROM memberships WHERE household_id=$1",[householdId]);
        await client.query("DELETE FROM households WHERE id=$1",[householdId]);
      }
      await client.query("DELETE FROM accounts WHERE id=ANY($1)",[ids]);
    });
    fs.rmSync(dir,{recursive:true,force:true});
    await database().end();
  }
});
