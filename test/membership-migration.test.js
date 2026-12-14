import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import pg from 'pg';

test('migrering skapar separata personer utan namnmatchning och bevarar historik', {skip: !process.env.MATRIK_TEST_DATABASE_URL || !process.env.MATRIK_MIGRATION_DATABASE_URL}, async () => {
  const url = new URL(process.env.MATRIK_MIGRATION_DATABASE_URL);
  assert.match(url.pathname, /^\/matrik_test_[a-f0-9]+$/);
  const client = new pg.Client({connectionString: url.toString()});
  await client.connect();
  const schema = `migration_test_${crypto.randomUUID().replaceAll('-','')}`;
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}, public`);
    for (const name of ['001_households.sql','002_person_link_household.sql','003_login_methods.sql','004_account_language.sql','005_account_challenges.sql'])
      await client.query(await fs.readFile(new URL(`../migrations/${name}`, import.meta.url),'utf8'));
    const [a,b,h,p] = Array.from({length:4},()=>crypto.randomUUID());
    await client.query("INSERT INTO accounts(id,display_name) VALUES($1,'Samma'),($2,'Samma')",[a,b]);
    await client.query("INSERT INTO households(id,name,created_by) VALUES($1,'Test',$2)",[h,a]);
    await client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,'owner'),($4,$5,$3,'member')",[crypto.randomUUID(),a,h,crypto.randomUUID(),b]);
    await client.query("INSERT INTO people(id,household_id,name,created_at) VALUES($1,$2,'Samma',now())",[p,h]);
    await client.query("INSERT INTO ratings(person_id,recipe_id,stars,updated_at) VALUES($1,'M001',5,now())",[p]);
    await client.query(await fs.readFile(new URL('../migrations/006_membership_people.sql', import.meta.url),'utf8'));
    // The old application can still create an incomplete membership after
    // phase one; activation must catch even that late write.
    const late = crypto.randomUUID();
    await client.query("INSERT INTO accounts(id,display_name) VALUES($1,'Sen')",[late]);
    await client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,'member')",[crypto.randomUUID(),late,h]);
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await client.query('SAVEPOINT before_activation');
    await client.query('SELECT activate_membership_people()');
    assert.equal((await client.query('SELECT enabled FROM membership_person_enforcement')).rows[0].enabled,true);
    await client.query('ROLLBACK TO SAVEPOINT before_activation');
    assert.equal((await client.query('SELECT enabled FROM membership_person_enforcement')).rows[0].enabled,false);
    assert.equal((await client.query('SELECT count(*)::int AS count FROM person_account_links')).rows[0].count,0);
    await client.query('SELECT activate_membership_people()');
    await client.query('SELECT activate_membership_people()');
    const links = await client.query('SELECT person_id,account_id,origin FROM person_account_links ORDER BY account_id');
    assert.equal(links.rowCount,3);
    assert.ok(links.rows.every(x=>x.origin==='automatic' && x.person_id!==p));
    assert.notEqual(links.rows[0].person_id,links.rows[1].person_id);
    assert.equal((await client.query('SELECT stars FROM ratings WHERE person_id=$1',[p])).rows[0].stars,5);
    assert.equal((await client.query('SELECT count(*)::int AS count FROM people')).rows[0].count,4);
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await client.query('SAVEPOINT invalid');
    await assert.rejects(client.query('UPDATE person_account_links SET revoked_at=now() WHERE account_id=$1',[a]), e=>e.code==='23514');
    await client.query('ROLLBACK TO SAVEPOINT invalid');
    // The deployed old code inserts a membership without a person. This
    // demonstrates why migration 006 is not backwards compatible with it.
    const oldAccount = crypto.randomUUID();
    await client.query("INSERT INTO accounts(id,display_name) VALUES($1,'Gammal klient')", [oldAccount]);
    await client.query('SAVEPOINT old_client');
    await assert.rejects(client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,'member')", [crypto.randomUUID(),oldAccount,h]), e=>e.code==='23514');
    await client.query('ROLLBACK TO SAVEPOINT old_client');
    // In isolation, model a controlled return to the old code: disable the
    // new enforcement without deleting any data, accept an old-style write,
    // then reactivate and check that all histories and new people survive.
    await client.query('UPDATE membership_person_enforcement SET enabled=false WHERE singleton');
    await client.query("INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,'member')", [crypto.randomUUID(),oldAccount,h]);
    await client.query('SELECT activate_membership_people()');
    assert.equal((await client.query('SELECT count(*)::int AS count FROM person_account_links')).rows[0].count,4);
    assert.equal((await client.query('SELECT stars FROM ratings WHERE person_id=$1',[p])).rows[0].stars,5);
  } finally { await client.query('ROLLBACK'); await client.end(); }
});
