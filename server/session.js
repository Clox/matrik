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

export function sessionAccount(request) {
  const hash = sessionHash(request);
  const session = hash && readSessions()[hash];
  return session?.expires > Date.now() ? session.accountId : null;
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

export function startSession(response, accountId, secure) {
  const id = crypto.randomBytes(32).toString("hex");
  const hash = crypto.createHash("sha256").update(id).digest("hex");
  const sessions = Object.fromEntries(
    Object.entries(readSessions()).filter(
      ([, value]) => value.expires > Date.now(),
    ),
  );
  sessions[hash] = {
    accountId,
    csrf: crypto.randomBytes(24).toString("hex"),
    expires: Date.now() + lifetimeSeconds * 1000,
  };
  writeSessions(sessions);
  response.setHeader(
    "Set-Cookie",
    `${cookieName}=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${lifetimeSeconds}${secure ? "; Secure" : ""}`,
  );
}

export function endSession(request, response, secure) {
  const hash = sessionHash(request);
  if (hash) {
    const sessions = readSessions();
    delete sessions[hash];
    writeSessions(sessions);
  }
  response.setHeader(
    "Set-Cookie",
    `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? "; Secure" : ""}`,
  );
}
