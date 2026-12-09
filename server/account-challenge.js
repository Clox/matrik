import crypto from "node:crypto";
import { database, transaction } from "./db.js";
import { activeSessionDigest } from "./session.js";
import { sendTransactional, MailDeliveryError } from "./mail.js";
import { renderMail } from "./mail-template.js";

const actions = new Set(["password", "remove-google", "remove-password", "link-google"]);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const ipAttempts = new Map();
function limitIp(ip) {
  const now = Date.now();
  if (ipAttempts.size > 20000) for (const [key, value] of ipAttempts) if (value.until < now) ipAttempts.delete(key);
  const item = ipAttempts.get(ip);
  const next = item && item.until > now ? item : { count: 0, until: now + 60 * 60_000 };
  if (++next.count > 30) throw fail("För många försök. Vänta en stund.", 429);
  ipAttempts.set(ip, next);
}
function digest(id, code) {
  const key = process.env.MATRIK_INVITE_SECRET;
  if (!key || key.length < 32) throw fail("Säkerhetsinställningen saknas.", 503);
  return crypto.createHmac("sha256", key).update(`${id}:${code}`).digest("hex");
}
function mask(email) {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 1)}${"•".repeat(Math.min(Math.max(name.length - 1, 2), 5))}@${domain}`;
}
function binding(request, accountId) {
  const session = activeSessionDigest(request, accountId);
  if (!session) throw fail("Logga in igen och försök på nytt.", 401);
  return session;
}
export async function requestChallenge(request, account, action, ip) {
  if (!actions.has(action)) throw fail("Ogiltig kontoåtgärd.", 422);
  limitIp(ip);
  const session = binding(request, account.id);
  const { rows } = await database().query("SELECT email, email_verified_at, language FROM accounts WHERE id=$1 AND disabled_at IS NULL", [account.id]);
  const current = rows[0];
  if (!current?.email || !current.email_verified_at) throw fail("Kontot behöver en verifierad e-postadress.", 403);
  const id = crypto.randomUUID();
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  await transaction(async (client) => {
    await client.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE", [account.id]);
    const sent = await client.query("SELECT count(*)::int AS account, count(*) FILTER (WHERE session_digest=$2)::int AS session, max(created_at) AS latest FROM account_challenges WHERE account_id=$1 AND created_at>now()-interval '1 hour'", [account.id, session]);
    const rate = sent.rows[0];
    if (rate.account >= 8 || rate.session >= 5) throw fail("För många koder har skickats. Försök igen senare.", 429);
    if (rate.latest && Date.now() - new Date(rate.latest).getTime() < 60_000) throw fail("Vänta en minut innan du begär en ny kod.", 429);
    await client.query("UPDATE account_challenges SET consumed_at=now() WHERE account_id=$1 AND session_digest=$2 AND action=$3 AND consumed_at IS NULL", [account.id, session, action]);
    await client.query("INSERT INTO account_challenges(id,account_id,session_digest,action,code_digest,email,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '10 minutes')", [id, account.id, session, action, digest(id, code), current.email]);
  });
  try {
    await sendTransactional({ to: current.email, ...renderMail("code", { language: current.language, code }) });
  } catch (error) {
    await database().query("UPDATE account_challenges SET consumed_at=now() WHERE id=$1", [id]);
    if (error instanceof MailDeliveryError && error.code === "limit") throw fail("E-postgränsen är nådd. Försök igen senare.", 503);
    throw fail("Koden kunde inte skickas. Försök igen senare.", 503);
  }
  return { ok: true, email: mask(current.email), retryAfterSeconds: 60 };
}
export async function verifyChallenge(request, accountId, action, code, ip) {
  if (!actions.has(action) || !/^\d{6}$/.test(String(code || ""))) throw fail("Ange den sexsiffriga koden.", 422);
  limitIp(ip);
  const session = binding(request, accountId);
  return transaction(async (client) => {
    const { rows } = await client.query("SELECT * FROM account_challenges WHERE account_id=$1 AND session_digest=$2 AND action=$3 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE", [accountId, session, action]);
    const record = rows[0];
    if (!record || record.expires_at <= new Date()) throw fail("Koden har gått ut. Begär en ny kod.", 400);
    if (record.attempts >= 5) throw fail("För många felaktiga försök. Begär en ny kod.", 429);
    if (record.verified_at) return { ok: true };
    if (!crypto.timingSafeEqual(Buffer.from(record.code_digest, "hex"), Buffer.from(digest(record.id, code), "hex"))) {
      await client.query("UPDATE account_challenges SET attempts=attempts+1 WHERE id=$1", [record.id]);
      return { ok: false };
    }
    await client.query("UPDATE account_challenges SET verified_at=now() WHERE id=$1", [record.id]);
    return { ok: true };
  });
}
export async function consumeChallenge(client, request, accountId, action) {
  const session = binding(request, accountId);
  const result = await client.query("UPDATE account_challenges SET consumed_at=now() WHERE id=(SELECT id FROM account_challenges WHERE account_id=$1 AND session_digest=$2 AND action=$3 AND verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at>now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE) RETURNING id", [accountId, session, action]);
  if (!result.rowCount) throw fail("Bekräfta din identitet med e-postkoden.", 403);
}

export async function cancelChallenge(request, accountId, action) {
  if (!actions.has(action)) throw fail("Ogiltig kontoåtgärd.", 422);
  const session = binding(request, accountId);
  await database().query("UPDATE account_challenges SET consumed_at=now() WHERE account_id=$1 AND session_digest=$2 AND action=$3 AND consumed_at IS NULL", [accountId, session, action]);
  return { ok: true };
}
