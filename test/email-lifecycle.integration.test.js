import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const databaseUrl = process.env.MATRIK_TEST_DATABASE_URL;
test("isolated database: Spanish registration, verification, password login and reset preserve one account", { skip: !databaseUrl }, async () => {
  process.env.MATRIK_DATABASE_URL = databaseUrl;
  process.env.MATRIK_PUBLIC_ORIGIN = "https://matrik.example.invalid";
  process.env.MATRIK_EMAIL_REGISTRATION_ENABLED = "true";
  process.env.MATRIK_FAMILY_ACCESS_MODE = "open";
  process.env.MATRIK_MAIL_PROVIDER = "brevo";
  process.env.MATRIK_MAIL_FROM_ADDRESS = "noreply@example.invalid";
  process.env.MATRIK_BREVO_API_KEY = "isolated-test-key";
  const { database } = await import("../server/db.js");
  const { registerEmail, verifyEmail, passwordAccount, requestReset, resetPassword } = await import("../server/email-auth.js");
  const email = `lifecycle-${crypto.randomUUID()}@example.invalid`;
  const password = "Long-isolated-test-password-2026!";
  const nextPassword = "Different-isolated-test-password-2026!";
  const originalFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (_url, options) => {
    sent.push(JSON.parse(options.body));
    return new Response(JSON.stringify({messageId:"isolated"}),{status:201});
  };
  try {
    const response = await registerEmail({email,password,language:"es",returnTo:"/join/ABCDEF"},"register-ip");
    assert.equal(response.ok,true);
    assert.match(sent[0].subject,/Confirma/i);
    assert.match(sent[0].textContent,/\/join\/ABCDEF#verify=/);
    const secret = sent[0].textContent.match(/#verify=([A-Za-z0-9_-]+)/)[1];
    const id = await verifyEmail(secret,"verify-ip");
    const account = (await database().query("SELECT id,language,registered_at FROM accounts WHERE id=$1",[id])).rows[0];
    assert.equal(account.language,"es");
    assert.equal(account.registered_at,null);
    assert.equal((await database().query("SELECT count(*)::int AS count FROM memberships WHERE account_id=$1",[id])).rows[0].count,0);
    assert.equal(await passwordAccount(email,password,"login-ip"),id);
    await assert.rejects(verifyEmail(secret,"verify-ip"),{status:400});
    await registerEmail({email,password,language:"sv"},"register-ip");
    assert.equal(sent.length,1,"existing address does not receive a new verification link");
    await requestReset(email,"reset-ip","/join/ABCDEF");
    assert.match(sent[1].subject,/Restablece/i);
    const resetSecret=sent[1].textContent.match(/#reset=([A-Za-z0-9_-]+)/)[1];
    assert.equal(await resetPassword(resetSecret,nextPassword,"reset-proof-ip"),id);
    await assert.rejects(resetPassword(resetSecret,nextPassword,"reset-proof-ip"),{status:400});
    assert.equal(await passwordAccount(email,nextPassword,"login-ip"),id);
    await assert.rejects(passwordAccount(email,password,"login-ip"),{status:401});
    await database().query("UPDATE accounts SET language=NULL WHERE id=$1",[id]);
    await requestReset(email,"reset-ip");
    assert.match(sent[2].subject,/Återställ/);
    assert.match(sent[2].textContent,/Använd länken inom 20 minuter/);
    assert.equal((await database().query("SELECT id FROM accounts WHERE lower(email)=$1",[email])).rowCount,1);
  } finally {
    globalThis.fetch=originalFetch;
    await database().query("DELETE FROM auth_tokens WHERE email=$1",[email]);
    await database().query("DELETE FROM accounts WHERE email=$1",[email]);
    await database().end();
  }
});
