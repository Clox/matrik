import fs from "node:fs";
import path from "node:path";

export const accessFile = () => path.resolve(
  process.env.MATRIK_FAMILY_ACCESS_FILE || ".local/family-access.txt",
);

export function normalizeEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw new Error("Ange en giltig e-postadress.");
  return email;
}

export function approvedEntries() {
  try {
    return new Set(fs.readFileSync(accessFile(), "utf8")
      .split(/\r?\n/).map((line) => {
        const entry = line.trim();
        return entry.startsWith("sub:") ? entry : entry.toLowerCase();
      })
      .filter((line) => line && !line.startsWith("#")));
  } catch (error) {
    if (error.code === "ENOENT") return new Set();
    throw error;
  }
}

export function mayUseAccount(identity) {
  if (process.env.MATRIK_FAMILY_ACCESS_MODE === "open") return true;
  if (!identity?.sub) return false;
  const entries = approvedEntries();
  if (entries.has(`sub:${identity.sub}`)) return true;
  return Boolean(identity.emailVerified && identity.email && entries.has(normalizeEmail(identity.email)));
}
