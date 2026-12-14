import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import argon2 from "argon2";

test("bild-API kräver systemadministratör och sparar appval separat från publicerade kortbilder", { skip: !process.env.MATRIK_TEST_DATABASE_URL }, async () => {
  process.env.MATRIK_DATABASE_URL = process.env.MATRIK_TEST_DATABASE_URL;
  const { database } = await import("../server/db.js");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-web-api-"));
  const admin = crypto.randomUUID(), member = crypto.randomUUID();
  const password = crypto.randomBytes(24).toString("base64url");
  const hash = await argon2.hash(password);
  const server = net.createServer();
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const env = { ...process.env, PORT: String(port), MATRIK_DATABASE_URL: process.env.MATRIK_TEST_DATABASE_URL,
    MATRIK_PUBLISHED_DIR: dir, MATRIK_IMAGE_DISPLAY_FILE: path.join(dir, "focus.json"),
    MATRIK_SESSION_FILE: path.join(dir, "sessions.json"), MATRIK_FAMILY_ACCESS_FILE: path.join(dir, "allow.txt"),
    MATRIK_PUBLIC_ORIGIN: "", MATRIK_HTTPS_ORIGIN: "" };
  let child;
  try {
    await database().query("INSERT INTO accounts(id,email,email_verified_at,password_hash,registered_at,system_admin) VALUES($1,$2,now(),$3,now(),true),($4,$5,now(),$3,now(),false)",
      [admin, `${admin}@example.invalid`, hash, member, `${member}@example.invalid`]);
    await fs.writeFile(env.MATRIK_FAMILY_ACCESS_FILE, `sub:${admin}\nsub:${member}\n`);
    await fs.mkdir(path.join(dir, "images"));
    await fs.writeFile(path.join(dir, "images", "a"), "original-a");
    await fs.writeFile(path.join(dir, "images", "b"), "original-b");
    const catalog = { catalog: { recipes: [{ id: "M001", imageId: "file-a", imageCrop: { x: 7 },
      selectedImageVariantId: "a", imageVariants: [{ id: "a", fileId: "file-a" }, { id: "b", fileId: "file-b" }] }], ingredientOptions: [] },
      imageIndex: { "M001:base": { filename: "a", mimeType: "image/png", etag: "a" }, "M001:a": { filename: "a", mimeType: "image/png", etag: "a" }, "M001:b": { filename: "b", mimeType: "image/png", etag: "b" } } };
    const catalogText = JSON.stringify(catalog);
    await fs.writeFile(path.join(dir, "catalog.json"), catalogText);
    await fs.writeFile(env.MATRIK_IMAGE_DISPLAY_FILE, JSON.stringify({ M001: { x: 42, y: 25, zoom: 1.2 } }));
    child = spawn(process.execPath, ["server/index.js"], { env, stdio: "ignore" });
    let ready = false;
    for (let attempt = 0; attempt < 300; attempt++) {
      if (child.exitCode !== null) throw new Error("Testservern avslutades före start.");
      try {
        const response = await fetch(`${origin}/api/status`);
        if (response.ok) { ready = true; break; }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(ready, "Testservern svarade inte inom 15 sekunder.");
    const login = async (id) => {
      const response = await fetch(`${origin}/auth/email/login`, { method: "POST", headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify({ email: `${id}@example.invalid`, password }) });
      assert.equal(response.status, 200);
      const cookie = response.headers.getSetCookie().find((item) => !item.includes("Max-Age=0")).split(";")[0];
      const status = await (await fetch(`${origin}/api/status`, { headers: { cookie } })).json();
      return { cookie, origin, "Content-Type": "application/json", "x-matrik-csrf": status.csrf };
    };
    const adminHeaders = await login(admin), memberHeaders = await login(member);
    const save = (headers, input) => fetch(`${origin}/api/recipes/M001/display`, { method: "PUT", headers, body: JSON.stringify(input) });
    assert.equal((await save(memberHeaders, { imageId: "file-b" })).status, 403);
    assert.equal((await save({ ...adminHeaders, "x-matrik-csrf": "wrong" }, { imageId: "file-b" })).status, 403);
    const saved = await save(adminHeaders, { imageId: "file-b", images: { "file-b": { x: 70, y: 30, zoom: 1.5 } } });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).display.webImageId, "file-b");
    const otherCatalog = await (await fetch(`${origin}/api/catalog`, { headers: memberHeaders })).json();
    assert.equal(otherCatalog.recipes[0].webImageId, "file-b");
    assert.equal(otherCatalog.recipes[0].webImageSettings["file-a"].x, 42);
    assert.equal(otherCatalog.recipes[0].imageId, "file-a");
    assert.deepEqual(otherCatalog.recipes[0].imageCrop, { x: 7 });
    assert.equal(await (await fetch(`${origin}/api/recipes/M001/image?image=file-b`, { headers: memberHeaders })).text(), "original-b");
    assert.equal(await (await fetch(`${origin}/api/recipes/M001/image`, { headers: memberHeaders })).text(), "original-a");
    assert.equal((await fetch(`${origin}/api/recipes/M001/image?image=foreign`, { headers: adminHeaders })).status, 404);
    const beforeInvalid = await fs.readFile(env.MATRIK_IMAGE_DISPLAY_FILE, "utf8");
    assert.equal((await save(adminHeaders, { imageId: "foreign" })).status, 422);
    assert.equal((await save(adminHeaders, { images: { "file-b": { x: 50, y: 50, zoom: 3 } } })).status, 422);
    assert.equal(await fs.readFile(env.MATRIK_IMAGE_DISPLAY_FILE, "utf8"), beforeInvalid);
    await save(adminHeaders, { imageId: "file-a" });
    const back = await (await fetch(`${origin}/api/catalog`, { headers: memberHeaders })).json();
    assert.deepEqual(back.recipes[0].webImageFocus, { x: 42, y: 25, zoom: 1.2 });
    assert.equal(await fs.readFile(path.join(dir, "catalog.json"), "utf8"), catalogText);
  } finally {
    if (child && child.exitCode === null) { child.kill(); await once(child, "exit"); }
    await database().query("DELETE FROM accounts WHERE id=ANY($1)", [[admin, member]]);
    await fs.rm(dir, { recursive: true, force: true });
  }
});
