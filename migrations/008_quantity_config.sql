-- Append-only configuration versions. Existing recipes and receipts remain unchanged.
CREATE TABLE quantity_config_versions (
  revision bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  configuration jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES accounts(id) ON DELETE SET NULL
);
