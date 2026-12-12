import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const sha256Pattern = /^[a-f0-9]{64}$/;
const gitShaPattern = /^[a-f0-9]{40}$/;
const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function canonicalJson(value) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Säkerhetsunderlaget innehåller ett ogiltigt tal.");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype)
    throw new Error("Säkerhetsunderlaget innehåller en otillåten datatyp.");
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
}

export function validateReleaseAttestationPayload(payload, { revision, now = Date.now(), maxAgeMs = 7 * 24 * 60 * 60 * 1000 } = {}) {
  if (!payload || payload.schema !== 2 || !gitShaPattern.test(payload.revision || "") || payload.revision !== revision)
    return { valid: false, reason: "Attesteringen gäller inte den exakta Git-revisionen." };
  if (!sha256Pattern.test(payload.sourceTreeSha256 || "") || !sha256Pattern.test(payload.artifact?.sha256 || ""))
    return { valid: false, reason: "Källträdet eller byggartefaktens hash saknas." };
  if (payload.tests?.command !== "npm run test:full" || payload.tests?.result !== "passed" ||
      payload.backupTests?.command !== "npm run test:backup" || payload.backupTests?.result !== "passed" ||
      payload.build?.command !== "npm run build" || payload.build?.result !== "passed" ||
      payload.runtimeDependencies?.command !== "npm ci --omit=dev" || payload.runtimeDependencies?.result !== "passed")
    return { valid: false, reason: "Full testsvit, backupverktygstester, produktionsbygge eller runtimeberoenden saknas." };
  const verifiedAt = Date.parse(payload.verifiedAt || "");
  if (!Number.isFinite(verifiedAt) || verifiedAt > now || now - verifiedAt > maxAgeMs)
    return { valid: false, reason: "Attesteringen har gått ut eller har ogiltig tid." };
  if (!payload.environment || typeof payload.environment.nodeVersion !== "string" ||
      !Number.isInteger(payload.environment.nodeMajor) || !payload.environment.packageLockSha256)
    return { valid: false, reason: "Attesteringen saknar byggmiljöns versionsuppgifter." };
  return { valid: true, reason: null };
}

export function signReleaseAttestation(payload, privateKey) {
  const signature = crypto.sign(null, Buffer.from(canonicalJson(payload)), privateKey).toString("base64url");
  return { payload, signature, algorithm: "Ed25519" };
}

export function verifyReleaseAttestation(record, publicKey, options = {}) {
  if (!record || record.algorithm !== "Ed25519" || typeof record.signature !== "string")
    return { valid: false, reason: "Attesteringen saknar en stödd kryptografisk signatur." };
  const fields = validateReleaseAttestationPayload(record.payload, options);
  if (!fields.valid) return fields;
  try {
    const valid = crypto.verify(null, Buffer.from(canonicalJson(record.payload)), publicKey,
      Buffer.from(record.signature, "base64url"));
    return valid ? { valid: true, reason: null, payload: record.payload }
      : { valid: false, reason: "Attesteringens signatur stämmer inte." };
  } catch {
    return { valid: false, reason: "Attesteringens signatur kunde inte verifieras." };
  }
}

export function encodeBase32(input) {
  let accumulator = 0;
  let bits = 0;
  let output = "";
  for (const byte of input) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += base32Alphabet[(accumulator >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) output += base32Alphabet[(accumulator << (5 - bits)) & 31];
  return output;
}

export function decodeBase32(value) {
  const normalized = String(value || "").toUpperCase().replace(/=+$/g, "");
  if (!normalized || !/^[A-Z2-7]+$/.test(normalized)) throw new Error("TOTP-hemligheten är inte giltig Base32.");
  let accumulator = 0;
  let bits = 0;
  const output = [];
  for (const character of normalized) {
    accumulator = (accumulator << 5) | base32Alphabet.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      output.push((accumulator >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function generateTotpSecret() {
  return encodeBase32(crypto.randomBytes(20));
}

export function totpCode(secret, counter) {
  if (!Number.isSafeInteger(counter) || counter < 0) throw new Error("TOTP-räknaren är ogiltig.");
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac("sha1", decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 15;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(value).padStart(6, "0");
}

export function verifyTotp(secret, token, { now = Date.now(), lastAcceptedCounter = -1, window = 1 } = {}) {
  if (!/^\d{6}$/.test(String(token || ""))) return { valid: false, reason: "Ange en giltig engångskod." };
  const current = Math.floor(now / 30_000);
  const offsets = Array.from({ length: window * 2 + 1 }, (_, index) => index - window)
    .sort((left, right) => right - left);
  for (const offset of offsets) {
    const counter = current + offset;
    if (counter <= lastAcceptedCounter || counter < 0) continue;
    const expected = Buffer.from(totpCode(secret, counter));
    const submitted = Buffer.from(String(token));
    if (expected.length === submitted.length && crypto.timingSafeEqual(expected, submitted))
      return { valid: true, counter, reason: null };
  }
  return { valid: false, reason: "Engångskoden är felaktig, utgången eller redan använd." };
}

export function approvalBinding({ action, requestId, revision, productionRevision, artifactSha256, sourceTreeSha256,
  attestationSha256, nonce, expiresAt }) {
  if (action !== "deploy" || !/^[a-f0-9-]{36}$/.test(requestId || "") || !gitShaPattern.test(revision || "") ||
      !gitShaPattern.test(productionRevision || "") || productionRevision === revision ||
      !sha256Pattern.test(artifactSha256 || "") || !sha256Pattern.test(sourceTreeSha256 || "") ||
      !sha256Pattern.test(attestationSha256 || "") || !/^[a-f0-9]{64}$/.test(nonce || "") ||
      !Number.isFinite(Date.parse(expiresAt || "")))
    throw new Error("Godkännandebegäran saknar en giltig, exakt målbindning.");
  return { action, requestId, revision, productionRevision, artifactSha256, sourceTreeSha256, attestationSha256, nonce, expiresAt };
}

export function signOperatorApproval(binding, operatorId, totpCounter, approvedAt, key) {
  const payload = { schema: 2, ...approvalBinding(binding), operatorId, totpCounter, approvedAt };
  const signature = crypto.sign(null, Buffer.from(canonicalJson(payload)), key).toString("base64url");
  return { payload, signature, algorithm: "Ed25519" };
}

export function verifyOperatorApproval(record, publicKey, expected = {}) {
  if (!record || record.algorithm !== "Ed25519" || !record.payload || typeof record.signature !== "string")
    return { valid: false, reason: "Operatörsgodkännandet saknar signatur." };
  try {
    const payload = { schema: 2, ...approvalBinding(record.payload) };
    if (record.payload.schema !== 2 || typeof record.payload.operatorId !== "string" ||
        !Number.isSafeInteger(record.payload.totpCounter) || !Number.isFinite(Date.parse(record.payload.approvedAt || "")))
      return { valid: false, reason: "Operatörsgodkännandet har ogiltiga fält." };
    Object.assign(payload, { operatorId: record.payload.operatorId,
      totpCounter: record.payload.totpCounter, approvedAt: record.payload.approvedAt });
    for (const [field, value] of Object.entries(expected))
      if (payload[field] !== value) return { valid: false, reason: "Operatörsgodkännandet gäller en annan revision eller artefakt." };
    const valid = crypto.verify(null, Buffer.from(canonicalJson(payload)), publicKey,
      Buffer.from(record.signature, "base64url"));
    if (!valid)
      return { valid: false, reason: "Operatörsgodkännandets signatur stämmer inte." };
    return { valid: true, reason: null, payload };
  } catch {
    return { valid: false, reason: "Operatörsgodkännandet kunde inte verifieras." };
  }
}

export async function assertPrivateOwnedFile(file, { uid = process.getuid?.(), expectedMode = 0o600 } = {}) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.uid !== uid || (stat.mode & 0o777) !== expectedMode)
    throw new Error("Betrodd säkerhetsfil måste vara en vanlig fil med strikt ägare och rättigheter.");
  return stat;
}

export async function assertPrivateOwnedDirectory(directory, { uid = process.getuid?.(), expectedMode = 0o700 } = {}) {
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== uid || (stat.mode & 0o777) !== expectedMode)
    throw new Error("Betrodd driftkatalog måste vara vanlig och privat för driftidentiteten.");
  return stat;
}

export async function assertImmutableTree(directory, { uid = process.getuid?.(), expectedOwnerUid = null,
  allowCurrentOwner = false, ancestorLevels = 0 } = {}) {
  const inspect = async (file, isRoot = false) => {
    const stat = await fs.lstat(file);
    if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile()) || (stat.mode & 0o222) !== 0 ||
        (!allowCurrentOwner && stat.uid === uid) ||
        (expectedOwnerUid !== null && stat.uid !== expectedOwnerUid))
      throw new Error("Verifierad artefakt måste vara skrivskyddad och skild från driftidentitetens ägarskap.");
    if (isRoot && !stat.isDirectory()) throw new Error("Verifierad artefakt måste vara en katalog.");
    if (stat.isDirectory())
      for (const entry of await fs.readdir(file)) await inspect(path.join(file, entry));
  };
  await inspect(directory, true);
  let ancestor = path.dirname(path.resolve(directory));
  for (let level = 0; level < ancestorLevels; level += 1) {
    const stat = await fs.lstat(ancestor);
    if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o222) !== 0 ||
        (!allowCurrentOwner && stat.uid === uid) ||
        (expectedOwnerUid !== null && stat.uid !== expectedOwnerUid && stat.uid !== 0))
      throw new Error("Katalogerna runt verifierad artefakt måste vara skrivskyddade och utanför driftidentitetens ägarskap.");
    ancestor = path.dirname(ancestor);
  }
}

export function createPrivateAuthorityStateStore(directory) {
  const statePath = path.join(path.resolve(directory), "state.json");
  const initialize = async () => {
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    await assertPrivateOwnedDirectory(directory);
  };
  return {
    async read() {
      await initialize();
      const stat = await fs.lstat(statePath).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
      if (!stat) return { schema: 1, proposals: {}, lastTotpCounter: -1, failedTotpAttempts: 0, failedTotpUntil: 0 };
      await assertPrivateOwnedFile(statePath);
      const value = JSON.parse(await fs.readFile(statePath, "utf8"));
      if (!value || value.schema !== 1 || typeof value.proposals !== "object" || Array.isArray(value.proposals) ||
          !Number.isSafeInteger(value.lastTotpCounter) ||
          value.failedTotpAttempts !== undefined && !Number.isSafeInteger(value.failedTotpAttempts) ||
          value.failedTotpUntil !== undefined && !Number.isSafeInteger(value.failedTotpUntil))
        throw new Error("Privat driftstatus har fel format.");
      return value;
    },
    async write(value) {
      await initialize();
      if (!value || value.schema !== 1 || typeof value.proposals !== "object" || Array.isArray(value.proposals) ||
          !Number.isSafeInteger(value.lastTotpCounter) ||
          value.failedTotpAttempts !== undefined && !Number.isSafeInteger(value.failedTotpAttempts) ||
          value.failedTotpUntil !== undefined && !Number.isSafeInteger(value.failedTotpUntil))
        throw new Error("Privat driftstatus har fel format.");
      const temporary = path.join(directory, `.state-${process.pid}-${crypto.randomUUID()}.tmp`);
      const handle = await fs.open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`);
        await handle.sync();
      } finally { await handle.close(); }
      await fs.rename(temporary, statePath);
      await assertPrivateOwnedFile(statePath);
      const directoryHandle = await fs.open(directory, "r");
      try { await directoryHandle.sync(); } finally { await directoryHandle.close(); }
    },
  };
}
