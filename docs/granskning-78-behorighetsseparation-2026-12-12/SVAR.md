# Matrik #78 – svar och leverans

## Levererat

Kod- och testrevisionen är `de382f0809733736ccbe9122763ea55a40c81cf8` på branchen `codex/matrik-shopping-hierarchy`. Produktionsrevisionen som lästes med `prod:status` och `prod:check` är `fb306f5ed5c16dfd59a776909ce0c334895100e9`, från `/home/oscar/projects/matrik-production`.

DEV kan bara skicka status och en exakt revisionsbegäran över ett begränsat Unix-uttag. En separat Ed25519-attestering binder Git-revision, källträd, testresultat och artefakthash. Oscar måste godkänna samma SHA och artefakthash i en separat portal med TOTP. Godkännandet är engångs, tidsbegränsat, signerat och skyddat mot replay; fem felaktiga koder ger en beständig 15-minutersspärr. Artefaktens ägare och skrivskydd kontrolleras och den hashverifieras före användning. DEV-admin och vanlig `--confirm` ger ingen driftbehörighet.

**Skarp drift är fortfarande blockerad.** DEV, produktion och produktionsprocess kör under Oscar UID 1000; de separata Linux-identiteterna, verifierartjänsten och root-installerade driftkomponenterna är inte installerade. Den kvarvarande `production-action.js` ändrar produktionsarbetskatalogen och kör fasta Git-, `systemctl`, `npm`- och filsystemsoperationer. Den får inte köras som deployeridentiteten eller ges direkt skrivbehörighet till produktionskod. Innan aktivering krävs en root-skyddad fast installationskomponent som endast installerar signerad release till ett förutbestämt mål. Inga tester mellan riktiga separata Linux-identiteter kunde därför genomföras. DEV-knappen är blockerad i den riktiga miljön. Ingen produktion eller produktionsbackup ändrades; Quire-statusarna lämnades orörda.

Oscar behöver administratörsåtkomst för att skapa `matrik-dev`, `matrik-verify`, `matrik-deploy` och `matrik-prod` som systemkonton utan interaktiv inloggning. Endast DEV läggs i gruppen `matrik-dev-submit`; inget konto får sudo- eller Dockeråtkomst. Produktionsprocessen ska flyttas till `matrik-prod` med sina nuvarande hemligheter privata. Kod/nycklar/tillstånd ska skyddas enligt steglistan i [driftmanualen](../utvecklingsmiljo.md#avgränsade-administratörsåtgärder-före-eventuell-installation). Ge inte deployern skrivåtkomst till produktionskoden; installera eller aktivera inte tjänster innan den fasta installationskomponenten och negativa tester som `matrik-dev` är färdiga.

## Verifiering och tid

- `npm run test:full`: 224/224 godkända.
- `npm run test:backup`: 12/12 godkända; inga verkliga Restic-repositoryn användes.
- `npm run build`: godkänt på 6,39 s; befintlig varning om JavaScript-chunk över 500 kB.
- Riktade driftbehörighetstester: 19/19 godkända, inklusive manipulerad artefakt, fel revision/Origin, replay, beständig TOTP-spärr, DEV-försök med `exec`/`approve` och `--confirm` utan operatörssignatur.
- Isolerad fejkadapter genomförde DEV-begäran, portalbekräftelse och kod-only flöde. Den återanvände verifierad byggartefakt och körde varken om tester, bygge, backup eller migrering.

Uppmätta steg i simuleringen: produktionskontroll 0 ms; releasekontroll 0 ms; riskklassning 0 ms; migreringskontroll 0 ms; artefaktkontroll 0 ms; disk- och backupkontroll 0 ms; installation 20 ms; omstart 15 ms; hälsokontroll 9 ms; journalföring 0 ms; totalt 44 ms. Install, omstart och hälsokontroll använde injicerade väntetider. Detta är inte faktisk produktionstid; sådan kan inte mätas före den saknade systeminstallationen.

## Skärmbilder

Skärmbilderna är syntetiska och tagna i isolerad förhandsvisning, 2880×2000 PNG:

- [Driftsättningsknapp](01-knapp.png)
- [Bekräftelsedialog](02-bekraftelse.png)
- [Pågående driftsättning](03-pagar.png)
- [Lyckad simulering](04-lyckad.png)
- [Blockerad begäran](05-blockerad.png)
- [Separat godkännandeportal](06-betrodd-portal.png)

Granskningsmappen innehåller totalt 8 filer inklusive denna rapport och skärmbilderna.
