export async function deploy(adapter, target, assessment = null) {
  const release = await adapter.inspect();
  if (release.revision === target) throw new Error("Målrevisionen körs redan.");
  if (!release.active || !release.clean || !release.correctDirectory || !release.ancestor || !release.pushed)
    throw new Error("Produktionskontroll misslyckades: tjänst, katalog, historik eller Git-status avviker.");
  const migrations = await adapter.migrations(release.revision,target);
  if (migrations.length && (!assessment || assessment.from !== release.revision || assessment.to !== target ||
      assessment.backwardCompatible !== true || JSON.stringify(assessment.files) !== JSON.stringify(migrations)))
    throw new Error("Nya migreringar kräver en exakt, granskad kompatibilitetsbedömning.");
  await adapter.testFull();
  await adapter.build();
  const backup = await adapter.completeBackup();
  await adapter.verifyBackup(backup);
  if (migrations.length) await adapter.migrate(target);
  try { await adapter.install(target); }
  catch (error) {
    if (!migrations.length) await adapter.recover(release.revision).catch(recovery => {
      throw new AggregateError([error,recovery],"Kodbytet och automatisk återstart av tidigare revision misslyckades.");
    });
    throw error;
  }
  await adapter.restart();
  await adapter.verifyRunning(target);
  await adapter.record({kind:"deploy",from:release.revision,to:target,backup,migrations});
  return {from:release.revision,to:target,backup,migrations};
}

export async function rollback(adapter, target, queuesClear) {
  const release = await adapter.inspect();
  if (!release.active || !release.clean || !release.correctDirectory)
    throw new Error("Produktionskontroll misslyckades före rollback.");
  if (!queuesClear) throw new Error("Frånkopplade enheters köer måste kontrolleras innan rollback.");
  const deployment = await adapter.lastDeployment();
  if (!deployment || deployment.to !== release.revision || deployment.from !== target || deployment.migrations.length)
    throw new Error("Säker kodrollback kan inte fastställas för dessa revisioner.");
  const currentBackup = await adapter.completeBackup();
  await adapter.verifyBackup(currentBackup);
  if (!await adapter.sameData(deployment.backup,currentBackup))
    throw new Error("Produktionsdata har ändrats efter driftsättningen. Rollback avbruten; ny backup bevarad.");
  await adapter.install(target);
  await adapter.restart();
  await adapter.verifyRunning(target);
  await adapter.record({kind:"rollback",from:release.revision,to:target,backup:currentBackup,migrations:[]});
  return {from:release.revision,to:target,backup:currentBackup};
}
