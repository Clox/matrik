import test from "node:test";
import assert from "node:assert/strict";
import { googleReauthResult } from "../server/google-reauth.js";

const now = 1_800_000_000_000;
const login = { reauthAccountId: "matrik-a", reauthGoogleSub: "google-a", nonce: "random-nonce", startedAt: now - 60_000 };
const account = { id: "matrik-a", googleSub: "google-a" };
const identity = { sub: "google-a", nonce: "random-nonce", authTime: now - 40_000 };

test("Google-återautentisering kräver samma Matrik-konto, Google-ID, nonce och färsk auth_time", () => {
  assert.equal(googleReauthResult(login, account, identity, now), "success");
  assert.equal(googleReauthResult(login, null, identity, now), "session_changed");
  assert.equal(googleReauthResult(login, { ...account, id: "matrik-b" }, identity, now), "session_changed");
  assert.equal(googleReauthResult(login, account, { ...identity, sub: "google-b" }, now), "wrong_account");
  assert.equal(googleReauthResult(login, account, { ...identity, nonce: "older" }, now), "failed");
  assert.equal(googleReauthResult(login, account, { ...identity, authTime: null }, now), "not_fresh");
  assert.equal(googleReauthResult(login, account, { ...identity, authTime: now - 10 * 60_000 }, now), "not_fresh");
  assert.equal(googleReauthResult(login, account, { ...identity, authTime: now + 60_000 }, now), "not_fresh");
});
