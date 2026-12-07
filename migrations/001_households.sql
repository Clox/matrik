CREATE TABLE accounts (
  id uuid PRIMARY KEY,
  google_sub text NOT NULL UNIQUE,
  display_name text NOT NULL DEFAULT '',
  registered_at timestamptz,
  system_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(google_sub) > 0),
  CHECK (length(display_name) <= 80)
);

CREATE TABLE households (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  CHECK (length(trim(name)) BETWEEN 1 AND 80)
);

CREATE TABLE memberships (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  household_id uuid NOT NULL REFERENCES households(id),
  role text NOT NULL CHECK (role IN ('owner', 'member', 'limited')),
  visible boolean NOT NULL DEFAULT true,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  CHECK (left_at IS NULL OR left_at >= joined_at)
);
CREATE UNIQUE INDEX memberships_active_unique ON memberships(account_id, household_id) WHERE left_at IS NULL;
CREATE INDEX memberships_household_active ON memberships(household_id) WHERE left_at IS NULL;

CREATE TABLE people (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  name text NOT NULL,
  created_at timestamptz NOT NULL,
  archived_at timestamptz,
  CHECK (length(trim(name)) BETWEEN 1 AND 80),
  UNIQUE (id, household_id)
);
CREATE TABLE person_account_links (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL REFERENCES people(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX person_links_active_person ON person_account_links(person_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX person_links_active_account_person ON person_account_links(person_id, account_id) WHERE revoked_at IS NULL;

CREATE TABLE ratings (
  person_id uuid NOT NULL REFERENCES people(id),
  recipe_id text NOT NULL,
  stars integer NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (person_id, recipe_id)
);
CREATE TABLE rating_history (
  id uuid PRIMARY KEY,
  position bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  person_id uuid NOT NULL REFERENCES people(id),
  recipe_id text NOT NULL,
  stars integer NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL
);

CREATE TABLE household_plans (
  household_id uuid PRIMARY KEY REFERENCES households(id),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  document jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE invites (
  id uuid PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  code_digest text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  prepared_person_id uuid REFERENCES people(id),
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  used_at timestamptz,
  used_by uuid REFERENCES accounts(id),
  CHECK (expires_at > created_at),
  CHECK ((used_at IS NULL) = (used_by IS NULL))
);
CREATE INDEX invites_household ON invites(household_id, created_at DESC);

CREATE TABLE invite_attempts (
  key_digest text PRIMARY KEY,
  attempts integer NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE applied_operations (
  household_id uuid NOT NULL REFERENCES households(id),
  operation_id uuid NOT NULL,
  digest text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id, operation_id)
);

CREATE TABLE migration_imports (
  source_key text PRIMARY KEY,
  household_id uuid NOT NULL REFERENCES households(id),
  source_digest text NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);
