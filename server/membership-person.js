import crypto from "node:crypto";

// Call inside the same transaction that creates the membership. IDs and names
// are never matched to an existing person without an explicit user choice.
export async function createAutomaticPerson(client, accountId, householdId) {
  const personId = crypto.randomUUID();
  await client.query(`INSERT INTO people(id,household_id,name,created_at)
    SELECT $1,$2,COALESCE(NULLIF(trim(display_name),''),'Medlem'),now()
    FROM accounts WHERE id=$3`, [personId, householdId, accountId]);
  await client.query(`INSERT INTO person_account_links(id,person_id,account_id,household_id,origin)
    VALUES($1,$2,$3,$4,'automatic')`, [crypto.randomUUID(), personId, accountId, householdId]);
  return personId;
}

export async function bumpPeopleRevision(client, householdId) {
  await client.query("UPDATE household_plans SET revision=revision+1,updated_at=now() WHERE household_id=$1", [householdId]);
}
