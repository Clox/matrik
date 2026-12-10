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

export function stateFingerprintSqlFor(tables) {
  if (!tables.length || tables.some(table => !stateTables.includes(table)))
    throw new Error("Ogiltiga tabeller för databasavtryck.");
  return `SELECT json_build_object(${tables
  .map(
    (table) =>
      `'${table}', (SELECT md5(coalesce(string_agg(to_jsonb(row)::text, E'\\n' ORDER BY to_jsonb(row)::text), '')) FROM ${table} row)`,
  )
  .join(", ")}) AS fingerprints`;
}

export const stateFingerprintSql = stateFingerprintSqlFor(stateTables);
