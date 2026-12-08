import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { accountById, accountFromGoogle } from "../server/households.js";
import { database } from "../server/db.js";

test("språkpreferensen tillhör kontot och isoleras mellan konton i PostgreSQL", { skip: !process.env.MATRIK_TEST_DATABASE_URL }, async () => {
  const suffix = crypto.randomUUID();
  const first = await accountFromGoogle(`language-first-${suffix}`, "Första");
  const second = await accountFromGoogle(`language-second-${suffix}`, "Andra");
  try {
    await database().query("UPDATE accounts SET language='es' WHERE id=$1", [first.id]);
    assert.equal((await accountById(first.id)).language, "es");
    assert.equal((await accountById(second.id)).language, null);
    await database().query("UPDATE accounts SET language='sv' WHERE id=$1", [second.id]);
    assert.equal((await accountById(first.id)).language, "es");
    assert.equal((await accountById(second.id)).language, "sv");
    await assert.rejects(database().query("UPDATE accounts SET language='de' WHERE id=$1", [first.id]), /language|check/i);
  } finally {
    await database().query("DELETE FROM accounts WHERE id=ANY($1::uuid[])", [[first.id, second.id]]);
  }
});
