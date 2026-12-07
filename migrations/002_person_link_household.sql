ALTER TABLE person_account_links ADD COLUMN household_id uuid;
UPDATE person_account_links l SET household_id=p.household_id FROM people p WHERE p.id=l.person_id;
ALTER TABLE person_account_links ALTER COLUMN household_id SET NOT NULL;
ALTER TABLE person_account_links ADD CONSTRAINT person_link_same_household
  FOREIGN KEY(person_id,household_id) REFERENCES people(id,household_id);
CREATE UNIQUE INDEX person_links_active_account_household
  ON person_account_links(account_id,household_id) WHERE revoked_at IS NULL;
