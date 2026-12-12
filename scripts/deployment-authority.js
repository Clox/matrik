import crypto from "node:crypto";
import { hashTree } from "./release-evidence.js";
import { approvalBinding, assertImmutableTree, signOperatorApproval, verifyOperatorApproval,
  verifyReleaseAttestation, verifyTotp } from "./deployment-security.js";

const sha256Pattern = /^[a-f0-9]{64}$/;
const gitShaPattern = /^[a-f0-9]{40}$/;

export function createDeploymentAuthority({ publicKey, privateKey, totpSecret, origin,
  loadRelease, getReadiness, readState, writeState, dispatch, now = () => Date.now(),
  proposalTtlMs = 10 * 60_000, maxPendingProposals = 50,
  maxTotpFailures = 5, totpLockMs = 15 * 60_000,
  artifactOwnerUid = null, allowCurrentArtifactOwner = false }) {
  if (!publicKey || !privateKey || !totpSecret || !origin || typeof loadRelease !== "function" ||
      typeof getReadiness !== "function" || typeof readState !== "function" ||
      typeof writeState !== "function" || typeof dispatch !== "function" ||
      (!allowCurrentArtifactOwner && (!Number.isSafeInteger(artifactOwnerUid) || artifactOwnerUid < 1)) ||
      !Number.isSafeInteger(maxPendingProposals) || maxPendingProposals < 1 ||
      !Number.isSafeInteger(maxTotpFailures) || maxTotpFailures < 1 ||
      !Number.isSafeInteger(totpLockMs) || totpLockMs < 1)
    throw new Error("Separat driftauktoritet saknar en obligatorisk skyddad komponent.");
  let serial = Promise.resolve();
  const exclusive = (work) => {
    const result = serial.then(work, work);
    serial = result.catch(() => {});
    return result;
  };

  async function verifiedRelease(revision) {
    if (!gitShaPattern.test(revision || "")) throw new Error("Målrevisionen är ogiltig.");
    const release = await loadRelease(revision);
    const checked = verifyReleaseAttestation(release?.attestation, publicKey, { revision, now: now() });
    if (!checked.valid) throw new Error(`Verifierad release avvisades: ${checked.reason}`);
    const payload = checked.payload;
    if (release.sourceTreeSha256 !== payload.sourceTreeSha256)
      throw new Error("Verifieringsunderlagets källträd stämmer inte med den signerade revisionen.");
    await assertImmutableTree(release.artifactDirectory, { expectedOwnerUid: artifactOwnerUid,
      allowCurrentOwner: allowCurrentArtifactOwner,
      ancestorLevels: allowCurrentArtifactOwner ? 0 : 2 });
    const artifact = await hashTree(release.artifactDirectory);
    if (artifact.sha256 !== payload.artifact.sha256 ||
        JSON.stringify(artifact.files) !== JSON.stringify(payload.artifact.files))
      throw new Error("Byggartefakten har ändrats efter attesteringen.");
    const attestationSha256 = crypto.createHash("sha256")
      .update(JSON.stringify(release.attestation)).digest("hex");
    return { ...release, revision, payload, artifact, attestationSha256 };
  }

  async function propose(revision) {
    return exclusive(async () => {
      const current = await status();
      if (!current.canRequest || current.target !== revision)
        throw Object.assign(new Error(`Begäran blockerad: ${(current.blockers || []).join(" ") || "revisionen är inte den verifierade målrevisionen."}`), { status: 409 });
      const release = await verifiedRelease(revision);
      const productionRevision = current.production?.revision;
      if (!gitShaPattern.test(productionRevision || "") || productionRevision === revision)
        throw Object.assign(new Error("Aktuell produktionsrevision kunde inte bindas till godkännandet."), { status: 409 });
      const state = await readState();
      const currentTime = now();
      const pending = Object.values(state.proposals || {}).filter((item) =>
        item?.status === "awaiting_operator" && Date.parse(item.expiresAt) > currentTime);
      if (pending.length >= maxPendingProposals)
        throw Object.assign(new Error("För många obearbetade godkännandebegäranden finns redan."), { status: 429 });
      for (const [id, item] of Object.entries(state.proposals || {}))
        if (item?.status === "awaiting_operator" && Date.parse(item.expiresAt) <= currentTime)
          state.proposals[id] = { ...item, status: "expired" };
      const createdAt = new Date(now()).toISOString();
      const binding = approvalBinding({ action: "deploy", requestId: crypto.randomUUID(), revision,
        productionRevision,
        artifactSha256: release.artifact.sha256, sourceTreeSha256: release.payload.sourceTreeSha256,
        attestationSha256: release.attestationSha256, nonce: crypto.randomBytes(32).toString("hex"),
        expiresAt: new Date(now() + proposalTtlMs).toISOString() });
      const proposal = { ...binding, createdAt, status: "awaiting_operator" };
      state.proposals = { ...(state.proposals || {}), [binding.requestId]: proposal };
      await writeState(state);
      return { id: binding.requestId, revision, productionRevision, artifactSha256: binding.artifactSha256,
        sourceTreeSha256: binding.sourceTreeSha256, expiresAt: binding.expiresAt,
        status: proposal.status, approvalUrl: `${origin}/approve/${binding.requestId}` };
    });
  }

  async function status() {
    const readiness = await getReadiness();
    const blockers = [...(readiness.blockers || [])];
    let release = null;
    if (gitShaPattern.test(readiness.target || "")) {
      try { release = await verifiedRelease(readiness.target); }
      catch (error) { blockers.push(error.message); }
    } else blockers.push("Aktuell målrevision saknas.");
    if (!readiness.ready) blockers.push("Driftsättningens produktionskontroller är inte godkända.");
    return { ...readiness, verification: release ? { valid: true, verifiedAt: release.payload.verifiedAt,
      artifactSha256: release.artifact.sha256, sourceTreeSha256: release.payload.sourceTreeSha256,
      tests: release.payload.tests, backupTests: release.payload.backupTests,
      build: release.payload.build, runtimeDependencies: release.payload.runtimeDependencies } : { valid: false },
      canRequest: Boolean(readiness.ready && release), blockers: [...new Set(blockers)] };
  }

  async function proposal(id) {
    if (!/^[a-f0-9-]{36}$/.test(id || "")) return null;
    const state = await readState();
    const saved = state.proposals?.[id];
    if (!saved) return null;
    try {
      const release = await verifiedRelease(saved.revision);
      if (saved.artifactSha256 !== release.artifact.sha256 ||
          !gitShaPattern.test(saved.productionRevision || "") ||
          saved.sourceTreeSha256 !== release.payload.sourceTreeSha256 ||
          saved.attestationSha256 !== release.attestationSha256)
        return { id, status: "blocked", reason: "Revision, verifieringsunderlag eller byggartefakt har ändrats." };
      return { id: saved.requestId, revision: saved.revision,
        productionRevision: saved.productionRevision,
        artifactSha256: saved.artifactSha256, sourceTreeSha256: saved.sourceTreeSha256,
        verifiedAt: release.payload.verifiedAt, expiresAt: saved.expiresAt,
        status: saved.status, risk: release.payload.risk || { level: "normal" },
        tests: release.payload.tests, backupTests: release.payload.backupTests,
        build: release.payload.build, runtimeDependencies: release.payload.runtimeDependencies };
    } catch (error) { return { id, status: "blocked", reason: error.message }; }
  }

  async function approve({ id, revision, artifactSha256, code, requestOrigin }) {
    if (requestOrigin !== origin) throw Object.assign(new Error("Godkännande måste göras från den separata driftportalen."), { status: 403 });
    return exclusive(async () => {
      const state = await readState();
      const saved = state.proposals?.[id];
      if (!saved || saved.status !== "awaiting_operator")
        throw Object.assign(new Error("Begäran saknas, har redan använts eller har avbrutits."), { status: 409 });
      if (Date.parse(saved.expiresAt) <= now())
        throw Object.assign(new Error("Godkännandebegäran har gått ut."), { status: 410 });
      if (saved.revision !== revision || saved.artifactSha256 !== artifactSha256)
        throw Object.assign(new Error("Bekräftelsen gäller inte den visade revisionen och byggartefakten."), { status: 409 });
      const readiness = await status();
      if (!readiness.canRequest || readiness.target !== saved.revision ||
          readiness.production?.revision !== saved.productionRevision)
        throw Object.assign(new Error("Produktion eller verifieringsstatus har ändrats sedan begäran skapades. Skapa en ny begäran."), { status: 409 });
      if (Number.isFinite(state.failedTotpUntil) && state.failedTotpUntil > now())
        throw Object.assign(new Error("För många felaktiga engångskoder. Försök igen efter spärrtiden."), { status: 429 });
      const release = await verifiedRelease(saved.revision);
      if (release.artifact.sha256 !== saved.artifactSha256 || release.payload.sourceTreeSha256 !== saved.sourceTreeSha256 ||
          release.attestationSha256 !== saved.attestationSha256)
        throw Object.assign(new Error("Verifieringsunderlag eller byggartefakt ändrades under väntan på godkännande."), { status: 409 });
      const otp = verifyTotp(totpSecret, code, { now: now(), lastAcceptedCounter: state.lastTotpCounter ?? -1 });
      if (!otp.valid) {
        state.failedTotpAttempts = (state.failedTotpAttempts || 0) + 1;
        if (state.failedTotpAttempts >= maxTotpFailures) {
          state.failedTotpAttempts = 0;
          state.failedTotpUntil = now() + totpLockMs;
        }
        await writeState(state);
        throw Object.assign(new Error(otp.reason), { status: state.failedTotpUntil > now() ? 429 : 403 });
      }
      const usedAt = new Date(now()).toISOString();
      const consumed = { ...saved, status: "approved", approvedAt: usedAt };
      state.proposals[id] = consumed;
      state.lastTotpCounter = otp.counter;
      state.failedTotpAttempts = 0;
      state.failedTotpUntil = 0;
      await writeState(state);
      const approval = signOperatorApproval({ action: "deploy", requestId: saved.requestId, revision: saved.revision,
        productionRevision: saved.productionRevision,
        artifactSha256: saved.artifactSha256, sourceTreeSha256: saved.sourceTreeSha256,
        attestationSha256: saved.attestationSha256, nonce: saved.nonce, expiresAt: saved.expiresAt },
      "oscar", otp.counter, usedAt, privateKey);
      try {
        const result = await dispatch({ revision: saved.revision, artifactDirectory: release.artifactDirectory,
          artifactSha256: release.artifact.sha256, approval });
        state.proposals[id] = { ...consumed, status: "dispatched", completedAt: new Date(now()).toISOString() };
        await writeState(state);
        return { id, status: "dispatched", revision: saved.revision, result };
      } catch (error) {
        state.proposals[id] = { ...consumed, status: "failed", error: String(error?.message || "Driftsättningen misslyckades.").slice(0, 240), completedAt: new Date(now()).toISOString() };
        await writeState(state);
        throw error;
      }
    });
  }

  return { status, propose, proposal, approve, verifiedRelease };
}

export function verifyAuthorityApproval(approval, publicKey, expected, { now = Date.now(), maxAgeMs = 10 * 60_000 } = {}) {
  const bindingFields = ["action", "requestId", "revision", "productionRevision", "artifactSha256", "sourceTreeSha256", "attestationSha256", "nonce", "expiresAt"];
  const result = verifyOperatorApproval(approval, publicKey, expected);
  if (!result.valid) return result;
  if (result.payload.action !== "deploy" || result.payload.operatorId !== "oscar" || !Number.isSafeInteger(result.payload.totpCounter) ||
      !gitShaPattern.test(result.payload.productionRevision || "") ||
      !sha256Pattern.test(result.payload.sourceTreeSha256) || !sha256Pattern.test(result.payload.attestationSha256) ||
      bindingFields.some((field) => typeof result.payload[field] !== "string"))
    return { valid: false, reason: "Godkännandet saknar fullständig bindning till revision, tester och artefakt." };
  const approvedAt = Date.parse(result.payload.approvedAt);
  const expiresAt = Date.parse(result.payload.expiresAt);
  if (!Number.isFinite(approvedAt) || approvedAt > now || now - approvedAt > maxAgeMs || expiresAt <= now ||
      expiresAt > approvedAt + maxAgeMs || Math.abs(Math.floor(approvedAt / 30_000) - result.payload.totpCounter) > 1)
    return { valid: false, reason: "Operatörsgodkännandet har gått ut eller har ogiltig tid." };
  return result;
}
