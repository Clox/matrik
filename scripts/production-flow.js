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
  if (readiness.risk.level === "extended") {
    backup = await measured("complete-backup", () => adapter.completeBackup(), options, timings);
    await measured("verify-backup", () => adapter.verifyBackup(backup), options, timings);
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
    migrations,
    risk: readiness.risk,
    verification: { verifiedAt: readiness.evidence.verifiedAt, artifactSha256: readiness.evidence.artifact.sha256 },
    rollbackArtifactDirectory: installResult?.rollbackArtifactDirectory || null,
    timings,
  };
  await measured("record", () => adapter.record(result), options, timings);
  return { from: release.revision, to: target, backup, migrations,
    mode: result.mode, risk: readiness.risk, timings, totalElapsedMs: timings.reduce((sum, item) => sum + item.elapsedMs, 0) };
}

export async function rollback(adapter, target, queuesClear) {
  const release = await adapter.inspect();
  if (!release.active || !release.clean || !release.correctDirectory)
    throw new Error("Produktionskontroll misslyckades före rollback.");
  if (!queuesClear) throw new Error("Frånkopplade enheters köer måste kontrolleras innan rollback.");
  const deployment = await adapter.lastDeployment();
  if (!deployment || deployment.to !== release.revision || deployment.from !== target ||
      !Array.isArray(deployment.migrations) || deployment.migrations.length ||
      !["code-only", "extended"].includes(deployment.mode))
    throw new Error("Säker kodrollback kan inte fastställas för dessa revisioner.");
  if (deployment.mode === "code-only" && deployment.risk?.level === "normal") {
    if (!deployment.rollbackArtifactDirectory) throw new Error("Verifierad kodrollbackartefakt saknas.");
    const installed = await adapter.install(target, { rollbackArtifactDirectory: deployment.rollbackArtifactDirectory, risk: { level: "normal" } });
    await adapter.restart();
    await adapter.verifyRunning(target);
    await adapter.record({ kind: "rollback", mode: "code-only", from: release.revision, to: target,
      backup: null, migrations: [], risk: deployment.risk,
      rollbackArtifactDirectory: installed?.rollbackArtifactDirectory || null });
    return { from: release.revision, to: target, backup: null, mode: "code-only" };
  }
  if (!deployment.backup)
    throw new Error("Driftsättningen saknar en godkänd kod- eller dataåterställningspunkt.");
  if (!deployment.rollbackArtifactDirectory)
    throw new Error("Verifierad kodrollbackartefakt saknas.");
  const currentBackup = await adapter.completeBackup();
  await adapter.verifyBackup(currentBackup);
  if (!await adapter.sameData(deployment.backup,currentBackup))
    throw new Error("Produktionsdata har ändrats efter driftsättningen. Rollback avbruten; ny backup bevarad.");
  const installed = await adapter.install(target, { rollbackArtifactDirectory: deployment.rollbackArtifactDirectory,
    risk: deployment.risk, allowExtendedRollback: true });
  await adapter.restart();
  await adapter.verifyRunning(target);
  await adapter.record({kind:"rollback",mode:"extended",from:release.revision,to:target,backup:currentBackup,
    migrations:[],risk:deployment.risk,rollbackArtifactDirectory:installed?.rollbackArtifactDirectory||null});
  return {from:release.revision,to:target,backup:currentBackup,mode:"extended"};
}
