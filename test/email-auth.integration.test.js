import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const databaseUrl = process.env.MATRIK_TEST_DATABASE_URL;
test("isolated database: verified Google login fills legacy account email without replacing an existing address", { skip: !databaseUrl }, async () => {
  process.env.MATRIK_DATABASE_URL = databaseUrl;
  const { database } = await import("../server/db.js");
  const { refreshGoogleEmail } = await import("../server/households.js");
  const legacyId = crypto.randomUUID();
  const existingId = crypto.randomUUID();
  const collisionId = crypto.randomUUID();
  const legacySub = `legacy-${legacyId}`;
  const existingSub = `existing-${existingId}`;
  const collisionSub = `collision-${collisionId}`;
  try {
    await database().query("INSERT INTO accounts(id,google_sub) VALUES($1,$2),($3,$4),($5,$6)", [legacyId,legacySub,existingId,existingSub,collisionId,collisionSub]);
    await refreshGoogleEmail(legacySub,"legacy@example.invalid",false);
    assert.equal((await database().query("SELECT email FROM accounts WHERE id=$1",[legacyId])).rows[0].email,null);
    await refreshGoogleEmail(legacySub,"legacy@example.invalid",true);
    const legacy = (await database().query("SELECT email,google_email,email_verified_at FROM accounts WHERE id=$1",[legacyId])).rows[0];
    assert.equal(legacy.email,"legacy@example.invalid");
    assert.equal(legacy.google_email,"legacy@example.invalid");
    assert.ok(legacy.email_verified_at);
    await refreshGoogleEmail(existingSub,"other@example.invalid",true);
    await refreshGoogleEmail(existingSub,"new-google@example.invalid",true);
    const existing = (await database().query("SELECT email,google_email FROM accounts WHERE id=$1",[existingId])).rows[0];
    assert.equal(existing.email,"other@example.invalid");
    assert.equal(existing.google_email,"new-google@example.invalid");
    await assert.rejects(refreshGoogleEmail(collisionSub,"other@example.invalid",true),{status:409});
  } finally {
    await database().query("DELETE FROM accounts WHERE id=ANY($1)",[[legacyId,existingId,collisionId]]);
  }
});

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
  const net = await import("node:net");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"matrik-auth-http-"));
  const ids=[crypto.randomUUID(),crypto.randomUUID()];
  const emails=ids.map(id=>`auth-${id}@example.invalid`);
  const passwords=ids.map(()=>crypto.randomBytes(24).toString("base64url"));
  const portReservation=net.createServer();
  await new Promise((resolve,reject)=>{
    portReservation.once("error",reject);
    portReservation.listen(0,"127.0.0.1",resolve);
  });
  const port=portReservation.address().port;
  await new Promise((resolve,reject)=>portReservation.close(error=>error?reject(error):resolve()));
  const origin=`http://127.0.0.1:${port}`;
  let child, householdId;
  try {
    for (let i=0;i<2;i++) await database().query("INSERT INTO accounts(id,email,email_verified_at,password_hash,test_account) VALUES($1,$2,now(),$3,true)",
      [ids[i],emails[i],await argon2.hash(passwords[i],{type:argon2.argon2id})]);
    fs.writeFileSync(path.join(dir,"family.txt"),ids.map(id=>`sub:${id}`).join("\n"),{mode:0o600});
    child=spawn(process.execPath,["server/index.js"],{cwd:path.resolve(import.meta.dirname,".."),
      env:{...process.env,MATRIK_DATABASE_URL:databaseUrl,MATRIK_FAMILY_ACCESS_FILE:path.join(dir,"family.txt"),
        MATRIK_SESSION_FILE:path.join(dir,"sessions.json"),MATRIK_INVITE_SECRET:"isolated-test-secret-that-is-long-enough-123456",
        PORT:String(port),MATRIK_PUBLIC_ORIGIN:"",MATRIK_HTTPS_ORIGIN:""},stdio:"ignore"});
    let serverReady=false;
    for(let i=0;i<300;i++) {
      if(child.exitCode!==null) throw new Error("Testservern avslutades före start.");
      try { const r=await fetch(`${origin}/api/status`); if(r.ok) {serverReady=true;break;} } catch {}
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(serverReady,"Testservern svarade inte inom 30 sekunder.");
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
    const wrongRemoval=await fetch(`${origin}/api/account/login-methods/google`,{method:"DELETE",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf},body:JSON.stringify({})});
    assert.equal(wrongRemoval.status,403);
    const firstDigest=crypto.createHash("sha256").update(first.cookie.split("=")[1]).digest("hex");
    for (const method of ["google","password"])
      await database().query("INSERT INTO account_challenges(id,account_id,session_digest,action,code_digest,email,expires_at,verified_at) VALUES($1,$2,$3,$4,'test',$5,now()+interval '10 minutes',now())",
        [crypto.randomUUID(),ids[0],firstDigest,`remove-${method}`,emails[0]]);
    const removals=await Promise.all(["google","password"].map(method=>fetch(`${origin}/api/account/login-methods/${method}`,{method:"DELETE",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf},body:JSON.stringify({currentPassword:passwords[0]})})));
    assert.deepEqual(removals.map(result=>result.status).sort(),[200,409]);
    const remaining=(await database().query("SELECT google_sub,password_hash FROM accounts WHERE id=$1",[ids[0]])).rows[0];
    assert.equal(Boolean(remaining.google_sub)+Boolean(remaining.password_hash),1);
    const created=await fetch(`${origin}/api/households`,{method:"POST",headers:{Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf},body:JSON.stringify({name:"Isolated test household"})});
    assert.equal(created.status,201);
    householdId=(await created.json()).id;
    const second=await login(1);
    assert.equal((await (await fetch(`${origin}/api/status`,{headers:{Cookie:second.cookie}})).json()).language,null);
    const secondRegister=await fetch(`${origin}/api/account/register`,{method:"POST",headers:{Cookie:second.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":second.csrf},body:JSON.stringify({displayName:"Test B"})});
    assert.equal(secondRegister.status,200);
    const denied=await fetch(`${origin}/api/households/${householdId}/people`,{headers:{Cookie:second.cookie}});
    assert.equal(denied.status,403);
    const firstHeaders={Cookie:first.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":first.csrf};
    const secondHeaders={Cookie:second.cookie,Origin:origin,"Content-Type":"application/json","x-matrik-csrf":second.csrf};
    const inviteResponse=await fetch(`${origin}/api/households/${householdId}/invitations`,{method:"POST",headers:firstHeaders,body:JSON.stringify({role:"member"})});
    assert.equal(inviteResponse.status,201);
    const invite=await inviteResponse.json();
    const before=await (await fetch(`${origin}/api/invitations/outgoing`,{headers:{Cookie:first.cookie}})).json();
    assert.equal(before.open,1);
    assert.deepEqual(before.accepted,[]);
    const privateStatus=await (await fetch(`${origin}/api/invitations/outgoing`,{headers:{Cookie:second.cookie}})).json();
    assert.equal(privateStatus.open,0);
    assert.deepEqual(privateStatus.accepted,[]);
    const accepted=await fetch(`${origin}/api/invitations/accept`,{method:"POST",headers:secondHeaders,body:JSON.stringify({code:invite.code,showPrevious:true})});
    assert.equal(accepted.status,200);
    const after=await (await fetch(`${origin}/api/invitations/outgoing`,{headers:{Cookie:first.cookie}})).json();
    assert.equal(after.open,0);
    assert.equal(after.accepted.length,1);
    assert.equal(after.accepted[0].memberName,"Test B");
    assert.equal(after.accepted[0].householdName,"Isolated test household");
    const revokedInvite=await (await fetch(`${origin}/api/households/${householdId}/invitations`,{method:"POST",headers:firstHeaders,body:JSON.stringify({role:"member"})})).json();
    assert.equal((await fetch(`${origin}/api/households/${householdId}/invitations/${revokedInvite.id}`,{method:"DELETE",headers:firstHeaders})).status,200);
    const expiredInvite=await (await fetch(`${origin}/api/households/${householdId}/invitations`,{method:"POST",headers:firstHeaders,body:JSON.stringify({role:"member"})})).json();
    await database().query("UPDATE invites SET created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE id=$1",[expiredInvite.id]);
    const finalOutgoing=await (await fetch(`${origin}/api/invitations/outgoing`,{headers:{Cookie:first.cookie}})).json();
    assert.equal(finalOutgoing.open,0);
    assert.equal(finalOutgoing.accepted.length,1);
    await database().query("UPDATE accounts SET google_sub=$2,password_hash=NULL WHERE id=$1",[ids[1],`test-google-${ids[1]}`]);
    const addPassword=()=>fetch(`${origin}/api/account/password`,{method:"POST",headers:secondHeaders,body:JSON.stringify({password:passwords[1]})});
    const withoutProof=await addPassword();
    assert.equal(withoutProof.status,403);
    assert.match((await withoutProof.json()).error,/e-postkoden/);
    const sessionId=second.cookie.split("=")[1];
    const sessionHash=crypto.createHash("sha256").update(sessionId).digest("hex");
    const challengeId=crypto.randomUUID();
    const code="024681";
    const codeDigest=crypto.createHmac("sha256","isolated-test-secret-that-is-long-enough-123456").update(`${challengeId}:${code}`).digest("hex");
    await database().query("INSERT INTO account_challenges(id,account_id,session_digest,action,code_digest,email,expires_at) VALUES($1,$2,$3,'password',$4,$5,now()+interval '10 minutes')",
      [challengeId,ids[1],sessionHash,codeDigest,emails[1]]);
    const checkCode=(headers,action,value)=>fetch(`${origin}/api/account/challenge/verify`,{method:"POST",headers,body:JSON.stringify({action,code:value})});
    assert.equal((await checkCode(firstHeaders,"password",code)).status,400,"annan kontosession får inte använda koden");
    assert.equal((await checkCode(secondHeaders,"remove-google",code)).status,400,"annan åtgärd får inte använda koden");
    assert.equal((await checkCode(secondHeaders,"password","999999")).status,400);
    assert.equal((await checkCode(secondHeaders,"password",code)).status,200);
    assert.equal((await addPassword()).status,200);
    await database().query("UPDATE accounts SET password_hash=NULL WHERE id=$1",[ids[1]]);
    assert.equal((await addPassword()).status,403,"förbrukad kod får inte återanvändas");
    const expiredId=crypto.randomUUID();
    await database().query("INSERT INTO account_challenges(id,account_id,session_digest,action,code_digest,email,expires_at) VALUES($1,$2,$3,'password','expired',$4,now()-interval '1 second')",
      [expiredId,ids[1],sessionHash,emails[1]]);
    assert.equal((await checkCode(secondHeaders,"password",code)).status,400,"utgången kod avvisas");
    await database().query("UPDATE account_challenges SET consumed_at=now() WHERE id=$1",[expiredId]);
    const lockedId=crypto.randomUUID();
    const lockedDigest=crypto.createHmac("sha256","isolated-test-secret-that-is-long-enough-123456").update(`${lockedId}:222222`).digest("hex");
    await database().query("INSERT INTO account_challenges(id,account_id,session_digest,action,code_digest,email,expires_at) VALUES($1,$2,$3,'password',$4,$5,now()+interval '10 minutes')",
      [lockedId,ids[1],sessionHash,lockedDigest,emails[1]]);
    for(let i=0;i<5;i++) assert.equal((await checkCode(secondHeaders,"password","111111")).status,400);
    assert.equal((await checkCode(secondHeaders,"password","111111")).status,429,"försöksgränsen gäller även efter fem fel");
  } finally {
    child?.kill();
    await transaction(async client=>{
      if(householdId) {
        await client.query("DELETE FROM invites WHERE household_id=$1",[householdId]);
        await client.query("DELETE FROM household_plans WHERE household_id=$1",[householdId]);
        await client.query("DELETE FROM memberships WHERE household_id=$1",[householdId]);
        await client.query("DELETE FROM person_account_links WHERE household_id=$1",[householdId]);
        await client.query("DELETE FROM people WHERE household_id=$1",[householdId]);
        await client.query("DELETE FROM households WHERE id=$1",[householdId]);
      }
      await client.query("DELETE FROM account_challenges WHERE account_id=ANY($1)",[ids]);
      await client.query("DELETE FROM accounts WHERE id=ANY($1)",[ids]);
    });
    fs.rmSync(dir,{recursive:true,force:true});
    await database().end();
  }
});
