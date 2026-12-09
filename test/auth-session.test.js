import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("enhetssessionen är beständig och spärras vid utloggning", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-session-test-"));
  process.env.MATRIK_SESSION_FILE = path.join(dir, "sessions.json");
  try {
    const { startSession, sessionAccount, endSession } = await import(
      `../server/session.js?test=${Date.now()}`
    );
    const headers = {};
    const response = { setHeader: (name, value) => (headers[name] = value) };
    startSession(response, "account-a", true);
    assert.match(headers["Set-Cookie"][0], /HttpOnly; SameSite=Lax/);
    assert.match(headers["Set-Cookie"][0], /; Secure$/);
    const cookie = headers["Set-Cookie"][0].split(";")[0];
    const request = { get: () => cookie };
    assert.equal(sessionAccount(request), "account-a");
    assert.equal(
      fs.statSync(process.env.MATRIK_SESSION_FILE).mode & 0o777,
      0o600,
    );
    endSession(request, response, true);
    assert.equal(sessionAccount(request), null);
    assert.match(headers["Set-Cookie"], /Max-Age=0/);
  } finally {
    delete process.env.MATRIK_SESSION_FILE;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Google-bevis är knutet till session och går bara att använda en gång", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-reauth-test-"));
  process.env.MATRIK_SESSION_FILE = path.join(dir, "sessions.json");
  try {
    const { startSession, grantGoogleReauth, hasGoogleReauth, consumeGoogleReauth } = await import(
      `../server/session.js?reauth=${Date.now()}`
    );
    const headers = {};
    startSession({ setHeader: (name, value) => (headers[name] = value) }, "account-a", false);
    const request = { get: () => headers["Set-Cookie"][0].split(";")[0] };
    assert.equal(hasGoogleReauth(request, "account-a"), false);
    assert.equal(grantGoogleReauth(request, "account-b"), false);
    assert.equal(grantGoogleReauth(request, "account-a"), true);
    assert.equal(consumeGoogleReauth(request, "account-b"), false);
    assert.equal(consumeGoogleReauth(request, "account-a"), true);
    assert.equal(consumeGoogleReauth(request, "account-a"), false);
  } finally {
    delete process.env.MATRIK_SESSION_FILE;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
