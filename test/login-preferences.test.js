import assert from "node:assert/strict";
import test from "node:test";
import {
  LAST_SUCCESSFUL_LOGIN_METHOD_KEY,
  PENDING_LOGIN_METHOD_KEY,
  beginGoogleLoginAttempt,
  clearPendingLoginMethod,
  completePendingLoginMethodAfterSuccess,
  emailLoginShouldStartExpanded,
  lastSuccessfulLoginMethod,
  rememberSuccessfulLoginMethod,
} from "../src/login-preferences.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

test("new login pages default closed and only a successful email login reopens email", () => {
  const local = memoryStorage();
  assert.equal(emailLoginShouldStartExpanded(local), false);

  assert.equal(rememberSuccessfulLoginMethod("email", local), true);
  assert.equal(lastSuccessfulLoginMethod(local), "email");
  assert.equal(emailLoginShouldStartExpanded(local), true);
  assert.deepEqual([...local.values], [[LAST_SUCCESSFUL_LOGIN_METHOD_KEY, "email"]]);
});

test("only a completed Google login replaces the last successful method", () => {
  const local = memoryStorage({ [LAST_SUCCESSFUL_LOGIN_METHOD_KEY]: "email" });
  const session = memoryStorage();
  beginGoogleLoginAttempt(session);

  assert.equal(completePendingLoginMethodAfterSuccess(false, local, session), false);
  assert.equal(lastSuccessfulLoginMethod(local), "email");
  assert.equal(session.getItem(PENDING_LOGIN_METHOD_KEY), "google");

  assert.equal(completePendingLoginMethodAfterSuccess(true, local, session), true);
  assert.equal(lastSuccessfulLoginMethod(local), "google");
  assert.equal(emailLoginShouldStartExpanded(local), false);
  assert.equal(session.getItem(PENDING_LOGIN_METHOD_KEY), null);
  assert.deepEqual([...local.values], [[LAST_SUCCESSFUL_LOGIN_METHOD_KEY, "google"]]);
});

test("invalid methods are ignored and a failed Google attempt can be cleared", () => {
  const local = memoryStorage();
  const session = memoryStorage();
  assert.equal(rememberSuccessfulLoginMethod("password", local), false);
  assert.equal(lastSuccessfulLoginMethod(local), null);

  beginGoogleLoginAttempt(session);
  clearPendingLoginMethod(session);
  assert.equal(completePendingLoginMethodAfterSuccess(true, local, session), false);
  assert.equal(lastSuccessfulLoginMethod(local), null);
});
