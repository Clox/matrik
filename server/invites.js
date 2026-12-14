import crypto from "node:crypto";
import { database, transaction } from "./db.js";
import { requireMembership } from "./households.js";
import { createAutomaticPerson, bumpPeopleRevision } from "./membership-person.js";

const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const bad = (message, status = 400) => Object.assign(new Error(message), { status });

export function invitationDigest(code) {
  const secret = process.env.MATRIK_INVITE_SECRET;
  if (!secret || Buffer.from(secret).length < 32)
    throw new Error("MATRIK_INVITE_SECRET måste vara minst 32 byte.");
  return crypto.createHmac("sha256", secret).update(String(code).toUpperCase()).digest("hex");
}

export function invitationCode() {
  return Array.from({ length: 6 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
}

function normalizedCode(value) {
  const code = String(value || "").trim().toUpperCase();
  if (code.length !== 6 || [...code].some((c) => !alphabet.includes(c)))
    throw bad("Inbjudningskoden är ogiltig.", 404);
  return code;
}

async function limitAttempts(client, accountId, ip) {
  const key = crypto.createHmac("sha256", process.env.MATRIK_INVITE_SECRET)
    .update(`${accountId || "guest"}|${ip || "unknown"}`).digest("hex");
  const { rows } = await client.query(
    `INSERT INTO invite_attempts(key_digest,attempts) VALUES($1,1)
     ON CONFLICT(key_digest) DO UPDATE SET
       attempts=CASE WHEN invite_attempts.window_started_at < now()-interval '15 minutes' THEN 1 ELSE invite_attempts.attempts+1 END,
       window_started_at=CASE WHEN invite_attempts.window_started_at < now()-interval '15 minutes' THEN now() ELSE invite_attempts.window_started_at END
     RETURNING attempts`, [key]);
  if (rows[0].attempts > 10) throw bad("För många kodförsök. Försök igen om en stund.", 429);
}

async function lookup(client, code, lock = false) {
  const { rows } = await client.query(
    `SELECT i.id, i.household_id AS "householdId", h.name AS "householdName",
      i.role, i.prepared_person_id AS "preparedPersonId", i.expires_at AS "expiresAt",
      i.revoked_at AS "revokedAt", i.used_at AS "usedAt"
     FROM invites i JOIN households h ON h.id=i.household_id
     WHERE i.code_digest=$1 ${lock ? "FOR UPDATE OF i" : ""}`,
    [invitationDigest(code)]);
  const invitation = rows[0];
  if (!invitation) throw bad("Inbjudningskoden finns inte.", 404);
  if (invitation.revokedAt) throw bad("Inbjudan har återkallats.", 410);
  if (invitation.usedAt) throw bad("Inbjudan har redan använts.", 410);
  if (new Date(invitation.expiresAt).getTime() <= Date.now()) throw bad("Inbjudan har gått ut.", 410);
  return invitation;
}

export async function previewInvitation(rawCode, accountId, ip) {
  await limitAttempts(database(), accountId, ip);
  const code = normalizedCode(rawCode);
  return transaction(async (client) => {
    const invitation = await lookup(client, code);
    const membership = accountId ? await client.query(
      "SELECT 1 FROM memberships WHERE account_id=$1 AND household_id=$2 AND left_at IS NULL",
      [accountId, invitation.householdId]) : null;
    return { householdId: invitation.householdId, householdName: invitation.householdName,
      role: invitation.role, expiresAt: invitation.expiresAt,
      preparedPersonId: invitation.preparedPersonId,
      alreadyMember: Boolean(membership?.rowCount) };
  });
}

export async function createInvitation(actorId, householdId, role = "member", preparedPersonId = null, origin) {
  if (!["owner", "member"].includes(role)) throw bad("Ogiltig inbjudningsroll.", 422);
  return transaction(async (client) => {
    await requireMembership(client, actorId, householdId, ["owner"]);
    if (preparedPersonId) {
      const { rowCount } = await client.query(
        `SELECT 1 FROM people p WHERE p.id=$1 AND p.household_id=$2 AND p.archived_at IS NULL
         AND NOT EXISTS(SELECT 1 FROM person_account_links l WHERE l.person_id=p.id AND l.revoked_at IS NULL)`,
        [preparedPersonId, householdId]);
      if (!rowCount) throw bad("Personen kan inte förberedas för koppling.", 409);
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = invitationCode();
      const id = crypto.randomUUID();
      const result = await client.query(
        `INSERT INTO invites(id,household_id,code_digest,role,prepared_person_id,created_by,expires_at)
         VALUES($1,$2,$3,$4,$5,$6,now()+interval '24 hours')
         ON CONFLICT(code_digest) DO NOTHING RETURNING expires_at AS "expiresAt"`,
        [id,householdId,invitationDigest(code),role,preparedPersonId,actorId]);
      if (result.rowCount) {
        const { rows } = await client.query("SELECT name FROM households WHERE id=$1", [householdId]);
        return { id, code, link: `${origin}/join/${code}`, householdName:rows[0].name,
          role, expiresAt:result.rows[0].expiresAt, preparedPersonId };
      }
    }
    throw bad("Kunde inte skapa en unik kod. Försök igen.", 503);
  });
}

export async function activeInvitations(actorId, householdId) {
  return transaction(async (client) => {
    await requireMembership(client, actorId, householdId, ["owner"]);
    const { rows } = await client.query(
      `SELECT id,role,prepared_person_id AS "preparedPersonId",created_at AS "createdAt",
       expires_at AS "expiresAt" FROM invites
       WHERE household_id=$1 AND revoked_at IS NULL AND used_at IS NULL AND expires_at>now()
       ORDER BY created_at DESC`, [householdId]);
    return rows;
  });
}

export async function outgoingInvitationStatus(actorId) {
  const { rows } = await database().query(
    `SELECT i.id, i.household_id AS "householdId", h.name AS "householdName",
       i.used_at AS "usedAt", a.display_name AS "memberName"
     FROM invites i
     JOIN households h ON h.id=i.household_id
     JOIN memberships m ON m.household_id=i.household_id AND m.account_id=$1
       AND m.left_at IS NULL AND m.role='owner'
     LEFT JOIN accounts a ON a.id=i.used_by
     WHERE i.created_by=$1 AND h.closed_at IS NULL AND (
       (i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>now()) OR
       (i.used_at>now()-interval '48 hours'))
     ORDER BY i.created_at DESC LIMIT 100`, [actorId]);
  return { accountId: actorId, open: rows.filter((row) => !row.usedAt).length,
    accepted: rows.filter((row) => row.usedAt).map(({ id, householdId, householdName, memberName }) =>
      ({ id, householdId, householdName, memberName })) };
}

export async function revokeInvitation(actorId, householdId, invitationId) {
  return transaction(async (client) => {
    await requireMembership(client, actorId, householdId, ["owner"]);
    const { rowCount } = await client.query(
      "UPDATE invites SET revoked_at=now() WHERE id=$1 AND household_id=$2 AND used_at IS NULL AND revoked_at IS NULL",
      [invitationId, householdId]);
    if (!rowCount) throw bad("Inbjudan saknas eller kan inte återkallas.", 404);
  });
}

export async function acceptInvitation(rawCode, accountId, ip, linkPersonConfirmed = false, showPrevious = true) {
  await limitAttempts(database(), accountId, ip);
  const code = normalizedCode(rawCode);
  return transaction(async (client) => {
    const invitation = await lookup(client, code, true);
    const existing = await client.query(
      "SELECT 1 FROM memberships WHERE account_id=$1 AND household_id=$2 AND left_at IS NULL",
      [accountId, invitation.householdId]);
    if (existing.rowCount) throw bad("Du är redan medlem i hushållet.", 409);
    if (!showPrevious) await client.query("UPDATE memberships SET visible=false WHERE account_id=$1 AND left_at IS NULL", [accountId]);
    try {
      await client.query(
        "INSERT INTO memberships(id,account_id,household_id,role) VALUES($1,$2,$3,$4)",
        [crypto.randomUUID(),accountId,invitation.householdId,invitation.role]);
    } catch (error) {
      if (error.code === "23505" && error.constraint === "memberships_active_unique")
        throw bad("Du är redan medlem i hushållet.", 409);
      throw error;
    }
    await client.query("SELECT 1 FROM household_plans WHERE household_id=$1 FOR UPDATE", [invitation.householdId]);
    const previous = await client.query("SELECT id,person_id FROM person_account_links WHERE account_id=$1 AND household_id=$2 AND revoked_at IS NULL FOR UPDATE", [accountId, invitation.householdId]);
    if (invitation.preparedPersonId && linkPersonConfirmed) {
      if (previous.rowCount) await client.query("UPDATE person_account_links SET revoked_at=now() WHERE id=$1", [previous.rows[0].id]);
      const person = await client.query("SELECT id FROM people WHERE id=$1 AND household_id=$2 AND archived_at IS NULL FOR UPDATE", [invitation.preparedPersonId, invitation.householdId]);
      if (!person.rowCount) throw bad("Personen är inte längre aktiv.", 409);
      const { rowCount } = await client.query(
        "SELECT 1 FROM person_account_links WHERE person_id=$1 AND revoked_at IS NULL",
        [invitation.preparedPersonId]);
      if (rowCount) throw bad("Personposten har redan kopplats. Kontakta hushållets ägare.", 409);
      await client.query("INSERT INTO person_account_links(id,person_id,account_id,household_id,origin) VALUES($1,$2,$3,$4,'selected')",
        [crypto.randomUUID(), invitation.preparedPersonId, accountId, invitation.householdId]);
    } else if (previous.rowCount) {
      await client.query("UPDATE people SET archived_at=NULL WHERE id=$1", [previous.rows[0].person_id]);
    } else {
      await createAutomaticPerson(client, accountId, invitation.householdId);
    }
    await bumpPeopleRevision(client, invitation.householdId);
    await client.query("UPDATE invites SET used_at=now(),used_by=$2 WHERE id=$1", [invitation.id,accountId]);
    return { householdId: invitation.householdId, householdName: invitation.householdName,
      role: invitation.role, linkedPerson: Boolean(invitation.preparedPersonId && linkPersonConfirmed) };
  });
}
