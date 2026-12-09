ALTER TABLE auth_tokens ADD COLUMN language text NOT NULL DEFAULT 'sv' CHECK (language IN ('sv','es'));
ALTER TABLE accounts ADD COLUMN google_email text;
UPDATE accounts SET google_email=email WHERE google_sub IS NOT NULL AND password_hash IS NULL AND email_verified_at IS NOT NULL;
CREATE TABLE account_challenges (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  session_digest text NOT NULL,
  action text NOT NULL CHECK (action IN ('password', 'remove-google', 'remove-password', 'link-google')),
  code_digest text NOT NULL,
  email text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_challenges_account_created ON account_challenges(account_id, created_at DESC);
CREATE INDEX account_challenges_session_created ON account_challenges(session_digest, created_at DESC);
