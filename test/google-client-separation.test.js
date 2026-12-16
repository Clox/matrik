import test from "node:test";
import assert from "node:assert/strict";
import { authUrl, oauth } from "../server/google.js";

test("familjeinloggning och redaktionell åtkomst använder varsin OAuth-klient", () => {
  const keys = [
    "MATRIK_ENVIRONMENT", "GOOGLE_CREDENTIALS_FILE", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
    "MATRIK_LOGIN_GOOGLE_CLIENT_ID", "MATRIK_LOGIN_GOOGLE_CLIENT_SECRET",
    "MATRIK_EDITORIAL_GOOGLE_CLIENT_ID", "MATRIK_EDITORIAL_GOOGLE_CLIENT_SECRET",
    "MATRIK_PUBLIC_ORIGIN",
  ];
  const before = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    delete process.env.MATRIK_ENVIRONMENT;
    delete process.env.GOOGLE_CREDENTIALS_FILE;
    process.env.GOOGLE_CLIENT_ID = "development-client";
    process.env.GOOGLE_CLIENT_SECRET = "development-secret";
    process.env.MATRIK_LOGIN_GOOGLE_CLIENT_ID = "production-login-client";
    process.env.MATRIK_LOGIN_GOOGLE_CLIENT_SECRET = "production-login-secret";
    process.env.MATRIK_EDITORIAL_GOOGLE_CLIENT_ID = "production-editorial-client";
    process.env.MATRIK_EDITORIAL_GOOGLE_CLIENT_SECRET = "production-editorial-secret";
    process.env.MATRIK_PUBLIC_ORIGIN = "https://matrik.se";
    const redirect = "https://matrik.se/auth/callback";
    const login = new URL(authUrl("login-state", redirect));
    const editorial = new URL(authUrl("editorial-state", redirect, true));
    const privateLogin = new URL(authUrl("private-state", "https://private.ts.net:8443/auth/callback"));
    assert.equal(login.searchParams.get("client_id"), "production-login-client");
    assert.equal(editorial.searchParams.get("client_id"), "production-editorial-client");
    assert.equal(privateLogin.searchParams.get("client_id"), "development-client");
    assert.equal(login.searchParams.get("scope"), "openid email profile");
    assert.match(editorial.searchParams.get("scope"), /spreadsheets/);
    assert.match(editorial.searchParams.get("scope"), /drive/);
    delete process.env.MATRIK_EDITORIAL_GOOGLE_CLIENT_SECRET;
    assert.throws(() => oauth(redirect, true), /ofullständig/);
    process.env.MATRIK_EDITORIAL_GOOGLE_CLIENT_SECRET = "production-editorial-secret";
    delete process.env.MATRIK_LOGIN_GOOGLE_CLIENT_SECRET;
    assert.throws(() => oauth(redirect), /ofullständig/);
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
