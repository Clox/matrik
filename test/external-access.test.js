import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setStateCookie, takeStateCookie } from "../server/oauth-state.js";
import { mayUseAccount } from "../server/family-access.js";

test("OAuth callback kräver state från samma webbläsare", () => {
  const state = "a".repeat(48);
  const headers = {};
  const response = { setHeader: (name, value) => { headers[name] = value; } };
  setStateCookie(response, state, true);
  assert.match(headers["Set-Cookie"], /HttpOnly; SameSite=Lax; Path=\/auth; Max-Age=600; Secure/);
  const request = { get: () => `${headers["Set-Cookie"].split(";")[0]}; other=1` };
  assert.equal(takeStateCookie(request, response, state, true), true);
  assert.match(headers["Set-Cookie"], /Max-Age=0; Secure/);
  assert.equal(takeStateCookie(request, response, "b".repeat(48), true), false);
  assert.equal(takeStateCookie({ get: () => "" }, response, state, true), false);
});

test("nya Google-konton kräver verifierad och godkänd e-post", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "matrik-access-"));
  const previous = process.env.MATRIK_FAMILY_ACCESS_FILE;
  const mode = process.env.MATRIK_FAMILY_ACCESS_MODE;
  process.env.MATRIK_FAMILY_ACCESS_FILE = path.join(dir, "allowed.txt");
  delete process.env.MATRIK_FAMILY_ACCESS_MODE;
  try {
    assert.equal(mayUseAccount({ sub: "user-a", email: "person@example.com", emailVerified: true }), false);
    fs.writeFileSync(process.env.MATRIK_FAMILY_ACCESS_FILE, "person@example.com\n");
    assert.equal(mayUseAccount({ sub: "user-a", email: "Person@Example.com", emailVerified: true }), true);
    assert.equal(mayUseAccount({ sub: "user-a", email: "person@example.com", emailVerified: false }), false);
    assert.equal(mayUseAccount({ sub: "user-b", email: "other@example.com", emailVerified: true }), false);
    fs.writeFileSync(process.env.MATRIK_FAMILY_ACCESS_FILE, "sub:existing-user\n");
    assert.equal(mayUseAccount({ sub: "existing-user" }), true);
  } finally {
    if (previous === undefined) delete process.env.MATRIK_FAMILY_ACCESS_FILE;
    else process.env.MATRIK_FAMILY_ACCESS_FILE = previous;
    if (mode === undefined) delete process.env.MATRIK_FAMILY_ACCESS_MODE;
    else process.env.MATRIK_FAMILY_ACCESS_MODE = mode;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("endast exakt konfigurerade adresser accepteras, utan proxyheaderstyrning", async () => {
  const beforePublic = process.env.MATRIK_PUBLIC_ORIGIN;
  const beforePrivate = process.env.MATRIK_HTTPS_ORIGIN;
  const beforePort = process.env.PORT;
  process.env.MATRIK_PUBLIC_ORIGIN = "https://matrik.se";
  process.env.MATRIK_HTTPS_ORIGIN = "https://private.ts.net:8443";
  process.env.PORT = "4174";
  try {
    const { requestOrigin } = await import(`../server/origins.js?test=${Date.now()}`);
    const request = (host) => ({ get: (name) => name === "host" ? host : "attacker.example" });
    assert.equal(requestOrigin(request("matrik.se")), "https://matrik.se");
    assert.equal(requestOrigin(request("private.ts.net:8443")), "https://private.ts.net:8443");
    assert.equal(requestOrigin(request("127.0.0.1:4174")), "http://127.0.0.1:4174");
    assert.equal(requestOrigin(request("matrik.se.attacker.example")), null);
    assert.equal(requestOrigin(request("127.0.0.1:9999")), null);
  } finally {
    if (beforePublic === undefined) delete process.env.MATRIK_PUBLIC_ORIGIN; else process.env.MATRIK_PUBLIC_ORIGIN = beforePublic;
    if (beforePrivate === undefined) delete process.env.MATRIK_HTTPS_ORIGIN; else process.env.MATRIK_HTTPS_ORIGIN = beforePrivate;
    if (beforePort === undefined) delete process.env.PORT; else process.env.PORT = beforePort;
  }
});
