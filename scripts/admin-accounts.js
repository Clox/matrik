import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import argon2 from "argon2";
import { database } from "../server/db.js";
import { accessFile, normalizeEmail } from "../server/family-access.js";
import { revokeAccountSessions } from "../server/session.js";

const [action, value, approval] = process.argv.slice(2);
if (!['create','disable','list'].includes(action) || (action !== 'list' && (!value || approval !== '--approve')))
  throw new Error('Använd: node scripts/admin-accounts.js create|disable EPOST_ELLER_ID --approve, eller list');
try {
  if (action === 'list') {
    const { rows } = await database().query('SELECT id,email,created_at,disabled_at FROM accounts WHERE test_account=true ORDER BY created_at DESC');
    for (const row of rows) console.log(`${row.id} ${row.email} ${row.disabled_at ? 'avaktiverat' : 'aktivt'}`);
  } else if (action === 'create') {
    const email = normalizeEmail(value);
    const existing = await database().query('SELECT id FROM accounts WHERE lower(email)=$1', [email]);
    if (existing.rowCount) throw new Error('Adressen finns redan i Matrik.');
    const id = crypto.randomUUID();
    const password = crypto.randomBytes(30).toString('base64url');
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    await database().query('INSERT INTO accounts(id,email,email_verified_at,password_hash,test_account) VALUES($1,$2,now(),$3,true)', [id,email,hash]);
    const allow = accessFile();
    fs.mkdirSync(path.dirname(allow), { recursive:true, mode:0o700 });
    fs.appendFileSync(allow, `\nsub:${id}\n`, {mode:0o600});
    fs.chmodSync(allow,0o600);
    const file = path.resolve('.local/test-account-credentials', `${id}.txt`);
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    fs.writeFileSync(file,`Matrik testkonto\nE-post: ${email}\nLösenord: ${password}\n`,{mode:0o600,flag:'wx'});
    console.log(`Testkonto ${id} skapat. Inloggningsuppgifter finns endast i ${file} (600).`);
  } else {
    const result = await database().query('UPDATE accounts SET disabled_at=now() WHERE id=$1 AND test_account=true AND disabled_at IS NULL RETURNING id',[value]);
    if (!result.rowCount) throw new Error('Aktivt testkonto med detta ID saknas.');
    revokeAccountSessions(result.rows[0].id);
    console.log(`Testkonto ${result.rows[0].id} är avaktiverat och sessionerna återkallade.`);
  }
} finally { await database().end(); }
