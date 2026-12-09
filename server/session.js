import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const file = path.resolve(
  process.env.MATRIK_SESSION_FILE || ".local/sessions.json",
);
const cookieName = "matrik_session";
const lifetimeSeconds = 30 * 24 * 60 * 60;

function readSessions() {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

function writeSessions(sessions) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(sessions), { mode: 0o600 });
  fs.renameSync(temporary, file);
  fs.chmodSync(file, 0o600);
}

function sessionHash(request) {
  const value = request
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  return /^[a-f0-9]{64}$/.test(value || "")
    ? crypto.createHash("sha256").update(value).digest("hex")
    : null;
}
export function activeSessionDigest(request, accountId) {
  const hash = sessionHash(request);
  const session = hash && readSessions()[hash];
  return session?.accountId === accountId && session.expires > Date.now() ? hash : null;
}

export function sessionIdentity(request) {
  const hash = sessionHash(request);
  const session = hash && readSessions()[hash];
  return session?.expires > Date.now() ? { sub: session.accountId,
    email: session.email || "", emailVerified: session.emailVerified === true,
    authAt: session.authAt || 0 } : null;
}

export function sessionAccount(request) { return sessionIdentity(request)?.sub || null; }

export function revokeAccountSessions(accountId, exceptRequest = null, aliases = []) {
  const sessions = readSessions();
  const except = exceptRequest && sessionHash(exceptRequest);
  for (const [hash, value] of Object.entries(sessions))
    if (hash !== except && (value.accountId === accountId || aliases.includes(value.accountId))) delete sessions[hash];
  writeSessions(sessions);
}

export function sessionCsrf(request) {
  const hash = sessionHash(request);
  if (!hash) return null;
  const sessions = readSessions();
  const session = sessions[hash];
  if (!session || session.expires <= Date.now()) return null;
  if (!session.csrf) {
    session.csrf = crypto.randomBytes(24).toString("hex");
    writeSessions(sessions);
  }
  return session.csrf;
}

export function grantGoogleReauth(request, accountId) {
  const hash = sessionHash(request);
  const sessions = readSessions();
  const session = hash && sessions[hash];
  if (!session || session.accountId !== accountId || session.expires <= Date.now()) return false;
  session.googleReauthAt = Date.now();
  writeSessions(sessions);
  return true;
}

export function consumeGoogleReauth(request, accountId) {
  const hash = sessionHash(request);
  const sessions = readSessions();
  const session = hash && sessions[hash];
  if (!session || session.accountId !== accountId || !session.googleReauthAt ||
    Date.now() - session.googleReauthAt > 5 * 60_000) return false;
  delete session.googleReauthAt;
  writeSessions(sessions);
  return true;
}

export function hasGoogleReauth(request, accountId) {
  const hash = sessionHash(request);
  const session = hash && readSessions()[hash];
  return Boolean(session && session.accountId === accountId && session.googleReauthAt &&
    Date.now() - session.googleReauthAt <= 5 * 60_000);
}

export function startSession(response, accountId, secure, email = "", emailVerified = false) {
  const id = crypto.randomBytes(32).toString("hex");
  const hash = crypto.createHash("sha256").update(id).digest("hex");
  const sessions = Object.fromEntries(
    Object.entries(readSessions()).filter(
      ([, value]) => value.expires > Date.now(),
    ),
  );
  sessions[hash] = {
    accountId,
    email,
    emailVerified,
    authAt: Date.now(),
    csrf: crypto.randomBytes(24).toString("hex"),
    expires: Date.now() + lifetimeSeconds * 1000,
  };
  writeSessions(sessions);
  const previous = response.getHeader?.("Set-Cookie");
  response.setHeader("Set-Cookie", [
    ...(previous ? (Array.isArray(previous) ? previous : [previous]) : []),
    `${cookieName}=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${lifetimeSeconds}${secure ? "; Secure" : ""}`,
  ]);
}

export function endSession(request, response, secure) {
  const hash = sessionHash(request);
  if (hash) {
    const sessions = readSessions();
    delete sessions[hash];
    writeSessions(sessions);
  }
  response.setHeader("Set-Cookie", `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? "; Secure" : ""}`);
}
