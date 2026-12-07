ALTER TABLE accounts ALTER COLUMN google_sub DROP NOT NULL;
ALTER TABLE accounts ADD COLUMN email text;
ALTER TABLE accounts ADD COLUMN email_verified_at timestamptz;
ALTER TABLE accounts ADD COLUMN password_hash text;
ALTER TABLE accounts ADD COLUMN test_account boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN disabled_at timestamptz;
CREATE UNIQUE INDEX accounts_verified_email_unique ON accounts (lower(email)) WHERE email_verified_at IS NOT NULL;
CREATE TABLE auth_tokens (
  digest text PRIMARY KEY,
  purpose text NOT NULL CHECK (purpose IN ('verify', 'reset')),
  email text NOT NULL,
  password_hash text,
  account_id uuid REFERENCES accounts(id),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_tokens_email_purpose ON auth_tokens (email, purpose, created_at);
