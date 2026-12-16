import { normalizeEmail } from "./family-access.js";

export function devGoogleConfigured(env = process.env) {
  return env.MATRIK_ENVIRONMENT === "development" &&
    Boolean(env.MATRIK_DEV_GOOGLE_CLIENT_ID && env.MATRIK_DEV_GOOGLE_CLIENT_SECRET &&
      env.MATRIK_DEV_GOOGLE_ALLOWED_EMAILS && env.MATRIK_HTTPS_ORIGIN);
}

export function devGoogleAllowed(identity, env = process.env) {
  if (!devGoogleConfigured(env) || !identity?.emailVerified || !identity.email || !identity.sub) return false;
  try {
    const entries = JSON.parse(env.MATRIK_DEV_GOOGLE_ALLOWED_EMAILS);
    return Array.isArray(entries) && entries.some(email => normalizeEmail(email) === normalizeEmail(identity.email));
  } catch { return false; }
}
