export const stateTables = [
  "accounts",
  "auth_tokens",
  "account_challenges",
  "applied_operations",
  "household_plans",
  "households",
  "invite_attempts",
  "invites",
  "memberships",
  "migration_imports",
  "people",
  "person_account_links",
  "rating_history",
  "ratings",
  "schema_migrations",
];

export const stateFingerprintSql = `SELECT json_build_object(${stateTables
  .map(
    (table) =>
      `'${table}', (SELECT md5(coalesce(string_agg(to_jsonb(row)::text, E'\\n' ORDER BY to_jsonb(row)::text), '')) FROM ${table} row)`,
  )
  .join(", ")}) AS fingerprints`;
