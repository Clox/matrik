import crypto from "node:crypto";
import argon2 from "argon2";
import { database, transaction } from "./db.js";
import { normalizeEmail, approvedEntries } from "./family-access.js";
import { publicOrigin, privateOrigin } from "./origins.js";
import { mailConfigured, sendTransactional, MailDeliveryError } from "./mail.js";
import { renderMail } from "./mail-template.js";

const bad = (message, status = 400) => Object.assign(new Error(message), { status });
const validEmail = (value) => { try { return normalizeEmail(value); } catch { throw bad("Ange en giltig e-postadress.",422); } };
const generic = { ok: true, message: "Om adressen kan användas skickar vi ett e-postmeddelande med nästa steg." };
async function neutralResponse(started) {
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, 1500 - (Date.now() - started))));
  return generic;
}
const tokenDigest = (token) => crypto.createHash("sha256").update(token).digest("hex");
const token = () => crypto.randomBytes(32).toString("base64url");
const passwordOk = (value) => typeof value === "string" && value.length >= 12 && Buffer.byteLength(value) <= 1024;
const dummyHash = await argon2.hash(crypto.randomBytes(24).toString("hex"), { type: argon2.argon2id });
const attempts = new Map();
function limit(key, maximum = 5) {
  const now = Date.now();
  if (attempts.size > 20000) for (const [k,v] of attempts) if (v.until < now) attempts.delete(k);
  const item = attempts.get(key);
  const next = item && item.until > now ? item : { count: 0, until: now + 15 * 60_000 };
  next.count++;
  attempts.set(key, next);
  if (next.count > maximum) throw bad("För många försök. Vänta en stund och försök igen.", 429);
}
const mailOrigin = publicOrigin || (process.env.MATRIK_ENVIRONMENT === "development"
  ? privateOrigin || (process.env.MATRIK_DEV_WEB_PORT
    ? `http://127.0.0.1:${process.env.MATRIK_DEV_WEB_PORT}` : null)
  : null);
function mailReady() { return mailConfigured() && Boolean(mailOrigin) && process.env.MATRIK_EMAIL_REGISTRATION_ENABLED === "true"; }
export const emailRegistrationReady = mailReady;
export async function notifySecurityChange(email, subject) {
  if (!mailConfigured() || !email) return;
  const { rows } = await database().query("SELECT language FROM accounts WHERE lower(email)=$1 AND email_verified_at IS NOT NULL LIMIT 1", [normalizeEmail(email)]);
  await sendTransactional({ to: email, ...renderMail("security", { language: rows[0]?.language }) });
}
export async function registerEmail(input, ip) {
  const started = Date.now();
  if (!mailReady()) throw bad("Registrering med e-post är inte tillgänglig ännu.", 503);
  limit(`register-ip:${ip}`, 8);
  const email = validEmail(input.email);
  const language = input.language === "es" ? "es" : "sv";
  limit(`register-email:${email}`);
  if (!passwordOk(input.password)) throw bad("Använd minst 12 tecken i lösenordet (högst 1024 byte).", 422);
  if (process.env.MATRIK_FAMILY_ACCESS_MODE !== "open" && !approvedEntries().has(email))
    return neutralResponse(started);
  const { rows } = await database().query("SELECT 1 FROM accounts WHERE lower(email)=$1 AND email_verified_at IS NOT NULL", [email]);
  if (rows[0]) { await argon2.verify(dummyHash, input.password); return neutralResponse(started); }
  const hash = await argon2.hash(input.password, { type: argon2.argon2id });
  const secret = token();
  await database().query(
    "INSERT INTO auth_tokens(digest,purpose,email,password_hash,language,expires_at) VALUES($1,'verify',$2,$3,$4,now()+interval '30 minutes')",
    [tokenDigest(secret), email, hash, language]);
  const returnTo = /^\/join\/[A-HJ-NP-Z2-9]{6}$/.test(String(input.returnTo || "")) ? input.returnTo : "/";
  try { await sendTransactional({ to: email, ...renderMail("verify", { language, url: `${mailOrigin}${returnTo}#verify=${encodeURIComponent(secret)}` }) }); }
  catch (error) {
    await database().query("UPDATE auth_tokens SET used_at=now() WHERE digest=$1", [tokenDigest(secret)]);
    console.warn("Account verification email delivery failed", { code: error instanceof MailDeliveryError ? error.code : "unknown" });
  }
  return neutralResponse(started);
}
export async function verifyEmail(secret, ip = "unknown") {
  limit(`verify-ip:${ip}`, 15);
  if (typeof secret !== "string" || secret.length < 40 || secret.length > 100) throw bad("Länken är ogiltig eller har gått ut.", 400);
  try { return await transaction(async (client) => {
    const { rows } = await client.query("SELECT * FROM auth_tokens WHERE digest=$1 AND purpose='verify' FOR UPDATE", [tokenDigest(secret)]);
    const record = rows[0];
    if (!record || record.used_at || new Date(record.expires_at) <= new Date()) throw bad("Länken är ogiltig eller har gått ut.", 400);
    const existing = await client.query("SELECT id FROM accounts WHERE lower(email)=$1 AND email_verified_at IS NOT NULL AND disabled_at IS NULL FOR UPDATE", [record.email]);
    if (existing.rowCount) throw bad("Adressen är redan registrerad. Logga in i stället.", 409);
    const id = crypto.randomUUID();
    await client.query("INSERT INTO accounts(id,email,email_verified_at,password_hash,language) VALUES($1,$2,now(),$3,$4)", [id, record.email, record.password_hash, record.language]);
    await client.query("UPDATE auth_tokens SET used_at=now() WHERE digest=$1", [record.digest]);
    return id;
  }); } catch (error) {
    if (error.code === "23505") throw bad("Adressen är redan registrerad. Logga in i stället.", 409);
    throw error;
  }
}
export async function passwordAccount(emailInput, password, ip) {
  limit(`login-ip:${ip}`, 20);
  const email = validEmail(emailInput);
  limit(`login-email:${email}`, 12);
  const { rows } = await database().query("SELECT id,password_hash,disabled_at FROM accounts WHERE lower(email)=$1 AND email_verified_at IS NOT NULL", [email]);
  const account = rows[0];
  const valid = await argon2.verify(account?.password_hash || dummyHash, String(password || "")).catch(() => false);
  if (!valid || !account || account.disabled_at) throw bad("Fel e-postadress eller lösenord.", 401);
  return account.id;
}
export async function requestReset(emailInput, ip, returnPath = "/") {
  const started = Date.now();
  if (!mailReady()) throw bad("E-posttjänsten är inte tillgänglig.", 503);
  limit(`reset-ip:${ip}`, 8);
  const email = validEmail(emailInput);
  limit(`reset-email:${email}`);
  const { rows } = await database().query("SELECT id,COALESCE(language,'sv') AS language FROM accounts WHERE lower(email)=$1 AND email_verified_at IS NOT NULL AND password_hash IS NOT NULL AND disabled_at IS NULL", [email]);
  if (!rows[0]) return neutralResponse(started);
  const secret = token();
  await database().query("INSERT INTO auth_tokens(digest,purpose,email,account_id,language,expires_at) VALUES($1,'reset',$2,$3,$4,now()+interval '20 minutes')", [tokenDigest(secret),email,rows[0].id,rows[0].language]);
  const returnTo = /^\/join\/[A-HJ-NP-Z2-9]{6}$/.test(String(returnPath || "")) ? returnPath : "/";
  try { await sendTransactional({ to: email, ...renderMail("reset", { language: rows[0].language, url: `${mailOrigin}${returnTo}#reset=${encodeURIComponent(secret)}` }) }); }
  catch (error) {
    await database().query("UPDATE auth_tokens SET used_at=now() WHERE digest=$1", [tokenDigest(secret)]);
    console.warn("Password reset email delivery failed", { code: error instanceof MailDeliveryError ? error.code : "unknown" });
  }
  return neutralResponse(started);
}
export async function resetPassword(secret, password, ip = "unknown") {
  limit(`reset-token-ip:${ip}`, 10);
  if (!passwordOk(password)) throw bad("Använd minst 12 tecken i lösenordet (högst 1024 byte).", 422);
  if (typeof secret !== "string" || secret.length < 40 || secret.length > 100) throw bad("Länken är ogiltig eller har gått ut.", 400);
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  return transaction(async (client) => {
    const { rows } = await client.query("SELECT * FROM auth_tokens WHERE digest=$1 AND purpose='reset' FOR UPDATE", [tokenDigest(secret)]);
    const record = rows[0];
    if (!record || record.used_at || new Date(record.expires_at) <= new Date()) throw bad("Länken är ogiltig eller har gått ut.", 400);
    await client.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [record.account_id]);
    const { rows: refreshed } = await client.query("SELECT used_at FROM auth_tokens WHERE digest=$1", [record.digest]);
    if (refreshed[0]?.used_at) throw bad("Länken är redan använd.", 400);
    const changed = await client.query("UPDATE accounts SET password_hash=$2 WHERE id=$1 AND disabled_at IS NULL RETURNING id", [record.account_id, hash]);
    if (!changed.rowCount) throw bad("Kontot är inte tillgängligt.", 400);
    await client.query("UPDATE auth_tokens SET used_at=now() WHERE purpose='reset' AND account_id=$1 AND used_at IS NULL", [record.account_id]);
    return changed.rows[0].id;
  });
}
export async function accountWithEmail(emailInput) {
  if (!emailInput) return null;
  const email = validEmail(emailInput);
  const { rows } = await database().query("SELECT id,password_hash,google_sub FROM accounts WHERE lower(email)=$1 AND email_verified_at IS NOT NULL AND disabled_at IS NULL", [email]);
  return rows[0] || null;
}
export async function linkGoogle(accountId, sub, email, emailVerified) {
  if (!emailVerified || !email) throw bad("Google-kontot behöver en verifierad e-postadress.", 403);
  try { return await transaction(async (client) => {
    const current = await client.query("SELECT id,google_sub FROM accounts WHERE id=$1 AND disabled_at IS NULL FOR UPDATE", [accountId]);
    if (!current.rowCount) throw bad("Kontot saknas.", 404);
    if (current.rows[0].google_sub && current.rows[0].google_sub !== sub) throw bad("Ett annat Google-konto är redan kopplat.", 409);
    const other = await client.query("SELECT id FROM accounts WHERE google_sub=$1 FOR UPDATE", [sub]);
    if (other.rowCount && other.rows[0].id !== accountId) throw bad("Google-kontot tillhör redan ett annat Matrik-konto.", 409);
    await client.query("UPDATE accounts SET google_sub=$2, google_email=$3, email=COALESCE(email,$3), email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1", [accountId,sub,normalizeEmail(email)]);
  }); } catch (error) {
    if (error.code === "23505") throw bad("Google-kontot eller e-postadressen tillhör redan ett annat konto.",409);
    throw error;
  }
}
