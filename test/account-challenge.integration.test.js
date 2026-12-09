import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const databaseUrl = process.env.MATRIK_TEST_DATABASE_URL;
test("isolated database: account code is bound to account, session and action, single-use, and delivery errors invalidate it", { skip: !databaseUrl }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-code-test-"));
  process.env.MATRIK_SESSION_FILE = path.join(dir, "sessions.json");
  process.env.MATRIK_DATABASE_URL = databaseUrl;
  process.env.MATRIK_INVITE_SECRET = "isolated-test-secret-that-is-long-enough-123456";
  process.env.MATRIK_MAIL_PROVIDER = "brevo";
  process.env.MATRIK_MAIL_FROM_ADDRESS = "noreply@example.invalid";
  process.env.MATRIK_BREVO_API_KEY = "isolated-test-key";
  const { database, transaction } = await import("../server/db.js");
  const { startSession, activeSessionDigest } = await import("../server/session.js");
  const { requestChallenge, verifyChallenge, consumeChallenge, cancelChallenge } = await import("../server/account-challenge.js");
  const accountId = crypto.randomUUID();
  const otherId = crypto.randomUUID();
  const email = `challenge-${accountId}@example.invalid`;
  const originalFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (_url, options) => {
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify({messageId:"isolated"}), {status:201});
  };
  function session(id) {
    const headers = {};
    startSession({getHeader:name=>headers[name],setHeader:(name,value)=>headers[name]=value},id,false,email,true);
    const cookie = headers["Set-Cookie"].at(-1).split(";")[0];
    return {get:name=>name === "cookie" ? cookie : null};
  }
  try {
    await database().query("INSERT INTO accounts(id,email,email_verified_at,language) VALUES($1,$2,now(),'es')", [accountId,email]);
    await database().query("INSERT INTO accounts(id,google_sub) VALUES($1,$2)", [otherId,`other-${otherId}`]);
    const first = session(accountId);
    const second = session(accountId);
    const other = session(otherId);
    assert.match((await requestChallenge(first,{id:accountId},"password","first-ip")).email, /@example.invalid$/);
    assert.match(sent.subject,/código/i);
    const code = sent.textContent.match(/\b\d{6}\b/)[0];
    await assert.rejects(verifyChallenge(second,accountId,"password",code,"second-ip"),{status:400});
    await assert.rejects(verifyChallenge(other,otherId,"password",code,"other-ip"),{status:400});
    await assert.rejects(verifyChallenge(first,accountId,"remove-google",code,"first-ip"),{status:400});
    assert.deepEqual(await verifyChallenge(first,accountId,"password","999999","first-ip"),{ok:false});
    assert.deepEqual(await verifyChallenge(first,accountId,"password",code,"first-ip"),{ok:true});
    await transaction(client=>consumeChallenge(client,first,accountId,"password"));
    await assert.rejects(transaction(client=>consumeChallenge(client,first,accountId,"password")),{status:403});
    await database().query("INSERT INTO account_challenges(id,account_id,session_digest,action,code_digest,email,verified_at,expires_at) VALUES($1,$2,$3,'password',$4,$5,now(),now()+interval '10 minutes')", [crypto.randomUUID(),accountId,activeSessionDigest(first,accountId),"0".repeat(64),email]);
    await cancelChallenge(first,accountId,"password");
    await assert.rejects(transaction(client=>consumeChallenge(client,first,accountId,"password")),{status:403});
    await database().query("UPDATE account_challenges SET created_at=now()-interval '2 minutes' WHERE account_id=$1",[accountId]);
    globalThis.fetch = async () => new Response("quota",{status:429});
    await assert.rejects(requestChallenge(first,{id:accountId},"password","first-ip"),{status:503});
    const {rows}=await database().query("SELECT consumed_at FROM account_challenges WHERE account_id=$1 ORDER BY created_at DESC LIMIT 1",[accountId]);
    assert.ok(rows[0].consumed_at);
  } finally {
    globalThis.fetch = originalFetch;
    await database().query("DELETE FROM account_challenges WHERE account_id=$1",[accountId]);
    await database().query("DELETE FROM accounts WHERE id=ANY($1)",[[accountId,otherId]]);
    await database().end();
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
