import test from "node:test";
import assert from "node:assert/strict";
import { devGoogleAllowed, devGoogleConfigured } from "../server/dev-google-login.js";
import { authUrl, isConfigured, oauth } from "../server/google.js";

test("DEV Google accepts only verified, explicitly approved identities", () => {
  const env = { MATRIK_ENVIRONMENT: "development", MATRIK_HTTPS_ORIGIN: "https://dev.matrik.se",
    MATRIK_DEV_GOOGLE_CLIENT_ID: "dev-id", MATRIK_DEV_GOOGLE_CLIENT_SECRET: "dev-secret",
    MATRIK_DEV_GOOGLE_ALLOWED_EMAILS: '["tester@example.org"]' };
  const identity = { sub: "123", email: "Tester@example.org", emailVerified: true };
  assert.equal(devGoogleConfigured(env), true);
  assert.equal(devGoogleAllowed(identity, env), true);
  for (const change of [{emailVerified:false}, {email:"other@example.org"}, {sub:""}])
    assert.equal(devGoogleAllowed({...identity, ...change}, env), false);
  assert.equal(devGoogleAllowed(identity, {...env, MATRIK_DEV_GOOGLE_ALLOWED_EMAILS:"broken"}), false);
  assert.equal(devGoogleAllowed(identity, {...env, MATRIK_ENVIRONMENT:"production"}), false);
  const keys = [...Object.keys(env), "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_SPREADSHEET_ID"];
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, env);
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_SPREADSHEET_ID;
    assert.equal(isConfigured("https://dev.matrik.se"), true);
    assert.equal(isConfigured("https://other.matrik.se"), false);
    const url = new URL(authUrl("state", "https://dev.matrik.se/auth/callback"));
    assert.equal(url.searchParams.get("client_id"), "dev-id");
    assert.equal(url.searchParams.get("scope"), "openid email profile");
    assert.throws(() => oauth("https://matrik.se/auth/callback"));
    delete process.env.MATRIK_DEV_GOOGLE_CLIENT_SECRET;
    assert.equal(isConfigured("https://dev.matrik.se"), false);
    assert.throws(() => oauth("https://dev.matrik.se/auth/callback"));
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
