-- Phase one is safe while the previous application still serves traffic.
-- Legacy links were explicitly selected in the previous application.
ALTER TABLE person_account_links ADD COLUMN origin text NOT NULL DEFAULT 'selected'
  CHECK (origin IN ('automatic', 'selected'));
CREATE TABLE membership_person_enforcement (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO membership_person_enforcement(singleton,enabled) VALUES (true,false);

CREATE FUNCTION check_membership_person() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT (SELECT enabled FROM membership_person_enforcement WHERE singleton) THEN
    RETURN NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM memberships m WHERE m.left_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM person_account_links l JOIN people p ON p.id=l.person_id
      WHERE l.account_id=m.account_id AND l.household_id=m.household_id
        AND l.revoked_at IS NULL AND p.archived_at IS NULL)) THEN
    RAISE EXCEPTION 'Aktivt medlemskap saknar aktiv person' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER membership_person_membership AFTER INSERT OR UPDATE OR DELETE ON memberships
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_membership_person();
CREATE CONSTRAINT TRIGGER membership_person_link AFTER INSERT OR UPDATE OR DELETE ON person_account_links
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_membership_person();
CREATE CONSTRAINT TRIGGER membership_person_person AFTER UPDATE OR DELETE ON people
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_membership_person();
CREATE CONSTRAINT TRIGGER membership_person_enforcement AFTER UPDATE ON membership_person_enforcement
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_membership_person();

-- Phase two runs once before the new server starts listening. The old server
-- must have been stopped by the deployment procedure before this is called.
CREATE FUNCTION activate_membership_people() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  LOCK TABLE memberships, people, person_account_links, household_plans IN SHARE ROW EXCLUSIVE MODE;
  IF (SELECT enabled FROM membership_person_enforcement WHERE singleton FOR UPDATE) THEN
    RETURN;
  END IF;
  UPDATE people p SET archived_at = NULL
  FROM person_account_links l, memberships m
  WHERE l.person_id=p.id AND l.revoked_at IS NULL AND p.archived_at IS NOT NULL
    AND m.account_id=l.account_id AND m.household_id=l.household_id AND m.left_at IS NULL;
  WITH missing AS MATERIALIZED (
    SELECT m.account_id, m.household_id, gen_random_uuid() AS person_id,
      COALESCE(NULLIF(trim(a.display_name), ''), 'Medlem') AS name
    FROM memberships m JOIN accounts a ON a.id=m.account_id
    WHERE m.left_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM person_account_links l WHERE l.account_id=m.account_id
        AND l.household_id=m.household_id AND l.revoked_at IS NULL)
  ), inserted AS (
    INSERT INTO people(id,household_id,name,created_at)
    SELECT person_id,household_id,name,now() FROM missing RETURNING id
  )
  INSERT INTO person_account_links(id,person_id,account_id,household_id,origin)
  SELECT gen_random_uuid(),m.person_id,m.account_id,m.household_id,'automatic'
  FROM missing m JOIN inserted i ON i.id=m.person_id;
  UPDATE household_plans SET revision=revision+1, updated_at=now()
    WHERE household_id IN (SELECT household_id FROM memberships WHERE left_at IS NULL);
  UPDATE membership_person_enforcement SET enabled=true WHERE singleton;
END $$;
