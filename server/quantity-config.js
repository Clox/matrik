import { database, transaction } from "./db.js";
import { defaultQuantityConfig } from "../shared/quantity-engine.js";
import { validateQuantityConfig } from "../shared/quantity-validation.js";
import { upgradeQuantityConfig } from "../shared/quantity-config-upgrade.js";
export async function readQuantityConfig() {
  const { rows } = await database().query(
    "SELECT revision, configuration FROM quantity_config_versions ORDER BY revision DESC LIMIT 1",
  );
  return rows.length
    ? { revision: Number(rows[0].revision), config: upgradeQuantityConfig(rows[0].configuration, defaultQuantityConfig) }
    : { revision: 0, config: defaultQuantityConfig };
}
export async function saveQuantityConfig(revision, config, accountId) {
  const errors = validateQuantityConfig(config);
  if (errors.length)
    throw Object.assign(new Error(errors.join(" ")), { status: 422 });
  return transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(489172043)");
    const { rows } = await client.query(
      "SELECT revision FROM quantity_config_versions ORDER BY revision DESC LIMIT 1",
    );
    if (Number(rows[0]?.revision || 0) !== revision)
      throw Object.assign(
        new Error("Mängdprofilerna har ändrats. Läs in den senaste versionen."),
        { status: 409 },
      );
    const result = await client.query(
      "INSERT INTO quantity_config_versions(configuration,created_by) VALUES($1,$2) RETURNING revision",
      [config, accountId],
    );
    return { revision: Number(result.rows[0].revision), config };
  });
}
export async function listQuantityVersions() {
  const { rows } = await database().query(
    "SELECT revision, configuration, created_at FROM quantity_config_versions ORDER BY revision DESC LIMIT 20",
  );
  return rows.map((row) => ({
    revision: Number(row.revision),
    config: upgradeQuantityConfig(row.configuration, defaultQuantityConfig),
    createdAt: row.created_at,
  }));
}
