import fs from "node:fs/promises";
import path from "node:path";

async function measured(name, work, options, timings) {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  await options.onStep?.({ name, state: "running", startedAt });
  try {
    const value = await work();
    const elapsedMs = Math.round(performance.now() - start);
    const item = { name, state: "completed", startedAt, elapsedMs };
    timings.push(item);
    await options.onStep?.(item);
    return value;
  } catch (error) {
    const elapsedMs = Math.round(performance.now() - start);
    const item = { name, state: "failed", startedAt, elapsedMs };
    timings.push(item);
    await options.onStep?.({ ...item, message: safeMessage(error) });
    throw error;
  }
}

function safeMessage(error) {
  const message = String(error?.message || "Driftsättningen misslyckades.");
  return message.length > 240 ? `${message.slice(0, 237)}…` : message;
}

export async function inspectDeployment(adapter, target, context = {}) {
  const { onStep, timings } = context;
  const run = (name, work) => timings
    ? measured(name, work, { onStep }, timings)
    : work();
  const blockers = [];
  const release = await run("verify-production", () => adapter.inspect());
  if (!/^[a-f0-9]{40}$/.test(target || "")) blockers.push("Målrevisionen saknar fullständig Git-SHA.");
  if (!release.active || !release.clean || !release.correctDirectory)
    blockers.push("Produktionstjänst, arbetskopia eller processkatalog kunde inte verifieras.");
  if (release.revision === target) blockers.push("Målrevisionen körs redan i produktion.");
  if (!release.ancestor || !release.pushed) blockers.push("Målrevisionen innehåller inte aktuell produktion eller finns inte på origin.");

  // Stop before tests, build and backup checks if the canonical development
  // branch has not yet absorbed the last deployed production revision.
  if (release.canonicalContainsProduction === false) {
    const message = "Kanoniska DEV-grenen innehåller inte den aktuella produktionsrevisionen. Integrera produktion i DEV före nästa release.";
    return { target, release, evidence: { valid: false, reason: message }, risk: null,
      migrations: [], migrationAssessment: null, compatibility: { compatible: false, reasons: [message] },
      disk: { ok: false, problems: [message] }, backup: { ok: false, problems: [message] },
      blockers: [message], ready: false };
  }

  const evidence = await run("verify-release", () => adapter.verifyRelease(target));
  if (!evidence.valid) blockers.push(evidence.reason || "Verifieringsunderlag saknas eller är ogiltigt.");
  const risk = await run("risk-assessment", () => adapter.assessRisk(release.revision, target));
  let migrations = [];
  try { migrations = await run("migration-check", () => adapter.migrations(release.revision, target)); }
  catch (error) { blockers.push(safeMessage(error)); }
  const migrationAssessment = await adapter.migrationAssessment?.(release.revision, target, migrations);
  if (migrations.length && !migrationAssessment?.valid)
    blockers.push("Nya migreringar kräver en exakt granskad kompatibilitetsbedömning.");
  const compatibility = evidence.valid ? await run("artifact-check", () => adapter.artifactCompatibility(evidence, release.environment)) : { compatible: false, reasons: [] };
  if (!compatibility.compatible) blockers.push(...(compatibility.reasons || ["Byggartefakten kan inte återanvändas i målmiljön."]));
  const disk = await run("disk-space-check", () => adapter.checkDiskSpace(evidence));
  if (!disk.ok) blockers.push(...(disk.problems || ["Tillräckligt diskutrymme kunde inte verifieras."]));
  const backup = await run("backup-check", () => adapter.checkBackupProtection());
  if (!backup.ok) blockers.push(...(backup.problems || ["Befintligt backupskydd är otillräckligt."]));
  return { target, release, evidence, risk, migrations, migrationAssessment, compatibility, disk, backup,
    blockers: [...new Set(blockers)], ready: blockers.length === 0 };
}

export async function deploy(adapter, target, assessment = null, options = {}) {
  const timings = [];
  const readiness = await inspectDeployment(adapter, target, { onStep: options.onStep, timings });
  if (!readiness.ready)
    throw new Error(`Driftsättning blockerad: ${readiness.blockers.join(" ")}`);

  const release = readiness.release;
  const migrations = readiness.migrations;
  const migrationAssessment = assessment || readiness.migrationAssessment;
  if (migrations.length && (!migrationAssessment || migrationAssessment.from !== release.revision ||
      migrationAssessment.to !== target || migrationAssessment.backwardCompatible !== true ||
      JSON.stringify(migrationAssessment.files) !== JSON.stringify(migrations)))
    throw new Error("Nya migreringar kräver en exakt, granskad kompatibilitetsbedömning.");

  if (options.confirm)
    await measured("operator-confirmation", () => options.confirm({
      from: release.revision,
      to: target,
      risk: readiness.risk,
      migrations,
      verification: readiness.evidence,
      backup: readiness.backup,
    }), options, timings);

  let backup = null;
  let backupTimings = null;
  if (readiness.risk.level === "extended") {
    backup = await measured("complete-backup", () => adapter.completeBackup(), options, timings);
    const backupVerification = await measured("verify-backup", () => adapter.verifyBackup(backup), options, timings);
    backupTimings = await adapter.backupTimings?.() || backupVerification?.timingsMs || null;
  }
  if (migrations.length)
    await measured("migrate", () => adapter.migrate(target), options, timings);

  let installResult;
  try {
    installResult = await measured("install", () => adapter.install(target, {
      artifactDirectory: readiness.evidence.artifactDirectory,
      artifact: readiness.evidence.artifact,
      risk: readiness.risk,
      onStep: options.onStep,
    }), options, timings);
  } catch (error) {
    if (!migrations.length)
      await measured("recover-code", () => adapter.recover(release.revision, {
        safeCodeRollback: readiness.risk.level === "normal",
        rollbackArtifactDirectory: adapter.previousArtifactDirectory,
      }), options, timings)
        .catch((recovery) => { throw new AggregateError([error, recovery], "Kodbytet och automatisk återstart av tidigare revision misslyckades."); });
    throw error;
  }

  try {
    await measured("restart", () => adapter.restart(), options, timings);
    await measured("health-check", () => adapter.verifyRunning(target), options, timings);
  } catch (error) {
    if (readiness.risk.level === "normal" && !migrations.length) {
      await measured("automatic-code-rollback", async () => {
        await adapter.recover(release.revision, { safeCodeRollback: true,
          rollbackArtifactDirectory: installResult?.rollbackArtifactDirectory || adapter.previousArtifactDirectory });
        await adapter.verifyRunning(release.revision);
      }, options, timings).catch((recovery) => {
        throw new AggregateError([error, recovery], "Hälsokontrollen misslyckades och automatisk kodrollback kunde inte verifieras.");
      });
    }
    throw error;
  }

  const result = {
    kind: "deploy",
    mode: readiness.risk.level === "normal" ? "code-only" : "extended",
    from: release.revision,
    to: target,
    backup,
    backupTimings,
    migrations,
    risk: readiness.risk,
    verification: { verifiedAt: readiness.evidence.verifiedAt, artifactSha256: readiness.evidence.artifact.sha256 },
    rollbackArtifactDirectory: installResult?.rollbackArtifactDirectory || null,
    timings,
  };
  await measured("record", () => adapter.record(result), options, timings);
  return { from: release.revision, to: target, backup, backupTimings, migrations,
    mode: result.mode, risk: readiness.risk, timings, totalElapsedMs: timings.reduce((sum, item) => sum + item.elapsedMs, 0) };
}

export async function rollback(adapter, target, queuesClear, options = {}) {
  if (!/^[a-f0-9]{40}$/.test(target || ""))
    throw new Error("Rollback kräver en fullständig 40-teckens Git-SHA.");
  const release = await adapter.inspect();
  if (!release.active || !release.clean || !release.correctDirectory)
    throw new Error("Produktionskontroll misslyckades före rollback.");
  if (!queuesClear) throw new Error("Frånkopplade enheters köer måste kontrolleras innan rollback.");
  const deployment = await adapter.lastDeployment();
  if (!deployment || deployment.to !== release.revision || deployment.from !== target ||
      !Array.isArray(deployment.migrations) || deployment.migrations.length ||
      !["code-only", "extended"].includes(deployment.mode))
    throw new Error("Säker kodrollback kan inte fastställas för dessa revisioner.");
  if (!deployment.rollbackArtifactDirectory)
    throw new Error("Verifierad kodrollbackartefakt saknas.");
  if (adapter.isAncestor && !await adapter.isAncestor(target, release.revision))
    throw new Error("Rollbackrevisionen är inte en förfader till aktuell produktion.");
  if (typeof options.confirm !== "function")
    throw new Error("Rollback kräver uttrycklig lokal operatörsbekräftelse.");

  const normalCodeOnly = deployment.mode === "code-only" && deployment.risk?.level === "normal";
  if (adapter.verifyRollbackArtifact) {
    const savedArtifact = await adapter.verifyRollbackArtifact(deployment.rollbackArtifactDirectory, target,
      release.revision, !normalCodeOnly);
    if (savedArtifact.mode !== deployment.mode)
      throw new Error("Sparad kodartefakts riskläge stämmer inte med driftsättningsjournalen.");
  }
  if (!normalCodeOnly && !deployment.backup)
    throw new Error("Driftsättningen saknar en godkänd kod- eller dataåterställningspunkt.");
  await options.confirm({ from: release.revision, to: target, mode: normalCodeOnly ? "code-only" : "extended",
    backupRequired: !normalCodeOnly, risk: deployment.risk });

  let currentBackup = null;
  if (!normalCodeOnly) {
    currentBackup = await adapter.completeBackup();
    await adapter.verifyBackup(currentBackup);
    if (!await adapter.sameData(deployment.backup, currentBackup))
      throw new Error("Produktionsdata har ändrats efter driftsättningen. Rollback avbruten; ny backup bevarad.");
  }

  let installed = null;
  const recoverCurrentCode = async () => {
    await adapter.recover(release.revision, { safeCodeRollback: true,
      rollbackArtifactDirectory: installed?.rollbackArtifactDirectory || adapter.previousArtifactDirectory });
    await adapter.verifyRunning(release.revision);
  };
  try {
    installed = await adapter.install(target, { rollbackArtifactDirectory: deployment.rollbackArtifactDirectory,
      risk: deployment.risk, allowExtendedRollback: !normalCodeOnly });
    await adapter.restart();
    await adapter.verifyRunning(target);
  } catch (error) {
    try { await recoverCurrentCode(); }
    catch (recoveryError) {
      throw new AggregateError([error, recoveryError], "Manuell rollback misslyckades och den tidigare produktionskoden kunde inte återställas.");
    }
    throw new Error(`Manuell rollback misslyckades; tidigare kod ${release.revision} återställd. Produktionsdata återställdes inte. ${safeMessage(error)}`);
  }

  const result = { kind: "rollback", mode: normalCodeOnly ? "code-only" : "extended",
    from: release.revision, to: target, backup: currentBackup, migrations: [], risk: deployment.risk,
    rollbackArtifactDirectory: installed?.rollbackArtifactDirectory || null };
  try { await adapter.record(result); }
  catch (error) {
    try { await recoverCurrentCode(); }
    catch (recoveryError) {
      throw new AggregateError([error, recoveryError], "Rollbackjournalen kunde inte skrivas och tidigare produktionskod kunde inte återställas.");
    }
    throw new Error(`Rollbackjournalen kunde inte skrivas; tidigare kod ${release.revision} återställd. Produktionsdata återställdes inte.`);
  }
  return { from: release.revision, to: target, backup: currentBackup, mode: result.mode };
}

export async function reconcile(adapter, { target, from, backupPath = null, confirm } = {}) {
  if (!/^[a-f0-9]{40}$/.test(target || "") || !/^[a-f0-9]{40}$/.test(from || ""))
    throw new Error("Avstämning kräver fullständiga 40-teckens Git-SHA-värden.");
  if (typeof confirm !== "function")
    throw new Error("Avstämning kräver uttrycklig lokal operatörsbekräftelse.");

  const release = await adapter.inspect();
  if (release.revision !== target || !release.active || !release.clean || !release.correctDirectory || !release.pushed)
    throw new Error("Produktionsrevision eller driftstatus avviker vid avstämning.");
  if (!await adapter.isAncestor(from, target))
    throw new Error("Tidigare revision kan inte verifieras.");
  const migrations = await adapter.migrations(from, target);
  const migrationAssessment = await adapter.migrationAssessment?.(from, target, migrations);
  if (migrations.length && (!migrationAssessment?.valid || migrationAssessment.from !== from ||
      migrationAssessment.to !== target || migrationAssessment.backwardCompatible !== true ||
      JSON.stringify(migrationAssessment.files) !== JSON.stringify(migrations)))
    throw new Error("Redan körda migreringar kräver en exakt granskad kompatibilitetsbedömning.");
  if (migrations.length && (typeof adapter.verifyAppliedMigrations !== "function" ||
      !await adapter.verifyAppliedMigrations(migrations)))
    throw new Error("Migreringarnas aktiva databasstatus kunde inte verifieras.");
  const existing = await adapter.lastDeployment();
  if (existing?.to === target) throw new Error("Driftsättningen är redan journalförd.");

  const rollbackArtifact = await adapter.findRollbackArtifact(from, target);
  if (!rollbackArtifact || !["code-only", "extended"].includes(rollbackArtifact.mode))
    throw new Error("Verifierad tidigare kodartefakt saknas för avstämningen.");
  if (migrations.length && rollbackArtifact.mode !== "extended")
    throw new Error("En driftsättning med migrering kräver en utökad rollbackartefakt.");
  const evidence = await adapter.verifyRelease(target);
  if (!evidence.valid || evidence.artifact?.sha256 !== rollbackArtifact.artifactSha256)
    throw new Error("Verifierad målrevision och sparad kodartefakt stämmer inte överens.");
  await adapter.verifyInstalledArtifact(target, evidence);
  if (migrations.length) await adapter.verifyRunning(target);
  let backup = null;
  if (migrations.length) {
    if (backupPath)
      throw new Error("Avstämning med migrering skapar en ny backup från aktuella produktionsdata.");
    if (typeof adapter.completeBackup !== "function" || typeof adapter.verifyBackup !== "function")
      throw new Error("Komplett backup och återställningskontroll saknas för migreringsavstämning.");
    backup = await adapter.completeBackup();
    await adapter.verifyBackup(backup);
  } else if (backupPath) {
    backup = backupPath;
  }
  if (backup) {
    const backupRoot = await fs.realpath(await adapter.backupRoot());
    const suppliedBackup = path.resolve(backup);
    const suppliedStat = await fs.lstat(suppliedBackup);
    const verifiedBackup = await fs.realpath(suppliedBackup);
    if (suppliedStat.isSymbolicLink() || !suppliedStat.isDirectory() || path.dirname(verifiedBackup) !== backupRoot)
      throw new Error("Backupkatalogen kan inte verifieras under produktionsbackuproten.");
    const readRegularJson = async (file) => {
      const fileStat = await fs.lstat(file);
      if (!fileStat.isFile() || fileStat.isSymbolicLink()) throw new Error("Backupens verifieringsfil är inte en vanlig fil.");
      return JSON.parse(await fs.readFile(file, "utf8"));
    };
    const marker = await readRegularJson(path.join(verifiedBackup, ".matrik-deployment-hold"));
    const manifest = await readRegularJson(path.join(verifiedBackup, "manifest.json"));
    if (marker.action !== "deploy" || marker.target !== target || manifest.includesEditorial !== true ||
        !manifest.stateFingerprints || typeof manifest.stateFingerprints !== "object")
      throw new Error("Driftsättningsbackupen kan inte verifieras.");
    await adapter.verifyBackupContents(verifiedBackup);
    backup = verifiedBackup;
  }
  if (rollbackArtifact.mode === "extended" && !backup)
    throw new Error(migrations.length
      ? "Utökad migreringsavstämning kräver en komplett verifierad backup."
      : "Utökad driftsättning kräver --backup-dir för avstämning.");
  await adapter.verifyRunning(target);
  const summary = { from, to: target, mode: rollbackArtifact.mode, backup, migrations };
  await confirm(summary);
  await adapter.record({ kind: "deploy", from, to: target, backup, migrations,
    mode: rollbackArtifact.mode, risk: { level: rollbackArtifact.mode === "extended" ? "extended" : "normal",
      reasons: [migrations.length ? "reconciled after verified migration" : "reconciled deployment"] },
    rollbackArtifactDirectory: rollbackArtifact.directory });
  return { from, to: target, backup, migrations, mode: rollbackArtifact.mode, reconciled: true };
}
