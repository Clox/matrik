# Granskningsunderlag – Matrik #78

## Revision och miljö

- Kod- och testrevision: `de382f0809733736ccbe9122763ea55a40c81cf8` på `codex/matrik-shopping-hierarchy`.
- Produktionsrevision som lästes med `prod:status` och `prod:check`: `fb306f5ed5c16dfd59a776909ce0c334895100e9`, tjänstens arbetskatalog `/home/oscar/projects/matrik-production`.
- DEV och produktionsprocessen kör fortfarande under Oscar UID 1000. Kontona `matrik-dev`, `matrik-verify`, `matrik-deploy` och `matrik-prod` saknas. Linux-UID-isolering kunde därför inte provköras.
- Ingen produktionsåtgärd eller produktionsbackup kördes. Quire-status ändrades inte.

## Säkerhetsändringar

- DEV-API:t kan endast läsa driftstatus och skicka en målrevision som begäran över ett begränsat Unix-uttag. `approve`, `start` och kommandofält avvisas. DEV-admin och tidigare tillåtelselista ger ingen driftbehörighet.
- Releaseattestering använder Ed25519 och binder full Git-SHA, verifierat källträd, test-/backup-/byggresultat och filvis SHA-256 för byggartefakten. Attesteringen måste vara färsk. Deployern kräver verifierarägda skrivskyddade releasefiler och räknar om artefakthashar.
- Den separata godkännandeportalen visar full revision, källträdshash, artefakthash och tester. Exakt revision och artefakthash krävs tillsammans med Oscars TOTP-kod. Godkännandet signeras separat, gäller en begäran, går ut efter tio minuter och har replay-skydd. Fem felaktiga koder spärrar vidare försök i 15 minuter; spärren skrivs atomiskt och fsync:as i privat tillstånd.
- Produktionskommandot avvisar vanlig `--confirm` plus `MATRIK_PRODUCTION_ACTION`; det kräver dessutom root-skyddad publik nyckel, engångsgodkännande och signerad release. Den gamla DEV-runnerns startväg är fail-closed.

### Kvar före skarp aktivering

Detta är en isolerad implementation av protokoll- och verifieringslogiken, inte en installerad Linux-behörighetsgräns. DEV-knappen är blockerad i den riktiga miljön eftersom driftauktoritet, separata konton, signerad verifierarleverans och root-installerade tjänster saknas. Den kvarvarande `scripts/production-action.js` gör Git-, `systemctl`, `npm`- och filsystemsoperationer i produktionsarbetskatalogen. Den får inte köras som deployeridentiteten eller få direkt skrivbehörighet till produktionskod. Innan aktivering behövs en root-skyddad, fast installationskomponent som endast installerar en verifierad release till ett förutbestämt mål. Se administratörsstegen i [`docs/utvecklingsmiljo.md`](../utvecklingsmiljo.md#avgränsade-administratörsåtgärder-före-eventuell-installation). Inga negativa tester med separata riktiga Linux-identiteter har körts.

## Testresultat

- `npm run test:full`: 224/224 godkända på Linux/PostgreSQL. Testdatabasen skapades isolerat och togs bort av testflödet.
- `npm run test:backup`: 12/12 godkända (0,033 s). De var enhetstester; inga verkliga Restic-repositoryn ändrades.
- `npm run build`: godkänt (6,39 s). Vite rapporterade befintlig storleksvarning för JavaScript-chunk över 500 kB.
- Riktade driftbehörighets-/produktionsflödestester: 19/19 godkända. De täcker signaturbindning, ändrad artefakt, fel revision, fel Origin, TOTP-replay och beständig spärr, DEV-försök med `exec`/`approve`, och `--confirm` utan operatörssignatur.
- Full isolerad simulering: DEV-begäran → separat portal → TOTP → signerad auktorisering → kod-only produktionsflöde med fejkadapter. Händelserna blev `install`, `restart`, hälsokontroll och journalföring. Inga tester, bygge, migrering eller backup upprepades.
- `git diff --check`: godkänt. `prod:status` och `prod:check` var läskontroller; ingen produktionskod eller data ändrades.

## Uppmätt simuleringstid

Tidsvärdena nedan är uppmätta från full simulering med fejkadapter. Install, omstart och hälsokontroll hade avsiktligt injicerade väntetider på cirka 20, 15 respektive 10 ms. Detta är inte en mätning av faktisk produktionstid.

| Moment | Uppmätt |
| --- | ---: |
| Produktionskontroll | 0 ms |
| Kontroll av signerad release | 0 ms |
| Riskklassning | 0 ms |
| Migreringskontroll | 0 ms |
| Artefaktkompatibilitet | 0 ms |
| Diskkontroll | 0 ms |
| Befintligt backupskydd | 0 ms |
| Installera återanvänd artefakt | 20 ms |
| Starta om tjänst | 15 ms |
| Hälsokontroll | 9 ms |
| Journalföring | 0 ms |
| **Totalt** | **44 ms** |

En verklig driftsättningstid kan inte mätas före installation av separata identiteter och den saknade installationskomponenten. För normal koduppdatering verifierar simuleringen att det färdigverifierade bygget återanvänds och att backup/migrering inte körs om.

## Skärmbilder

Samtliga är PNG i 2880×2000. De visar isolerade, syntetiska UI-tillstånd; de är inte skärmbilder av en skarp driftsättning.

- [Driftsättningsknapp](01-knapp.png)
- [Bekräftelsedialog](02-bekraftelse.png)
- [Pågående driftsättning](03-pagar.png)
- [Lyckad simulering](04-lyckad.png)
- [Blockerad begäran](05-blockerad.png)
- [Separat godkännandeportal](06-betrodd-portal.png)

Granskningsmappen innehåller sex PNG-filer och två Markdown-filer, totalt 8 filer.
