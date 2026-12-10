# Uppgift #74: tekniskt granskningsunderlag, 2026-12-10

## Miljö och skyddsgräns

- Utvecklingsgren: `codex/matrik-backup-infrastructure`, utgångspunkt `02fcfed` från `origin/main` efter hämtning. `c9269b7` är förfader.
- Produktion: separat arbetskopia `/home/oscar/projects/matrik-production`, aktiv på `c9269b7`, verifierad med `prod:status` och `prod:check` före arbetet.
- Produktionens systemd-timers, installerade skript, databas och backupkatalog har inte ändrats. Den senaste journalrefererade rollbackpunkten ligger kvar lokalt.
- Ingen befintlig backup eller migrationsfil har raderats. Inget `forget` eller `prune` har körts på det verkliga Matrik-repositoryt. Det enda gallringsprovet gjordes i ett nybyggt syntetiskt lokalt Restic-repository.

## Extern pilot

Destinationen `rclone:matrik-drive:Backups/Matrik/restic` är ett separat krypterat Restic-repository på Oscars befintliga Google Drive. Den använder separat Restic-lösenord, men rclone-konfigurationen är en privat kopia med samma befintliga OAuth-klient och token som Teleleta. Projekten delar därmed konto och OAuth-behörighet, men inte Restic-repository eller retention. Ingen synkroniserad Drive-katalog användes. Drive rapporterade 2 TB kvot och 1 284 662 653 401 byte ledigt efter de tre pilotpunkterna. Abonnemangets pris har inte verifierats; ingen ny tjänst beställdes.

Privat återställningskit med lösenord, repositoryadress, full rclone-konfiguration och återauktoriseringssteg finns lokalt med 0600. Oscar bekräftade att separat Bitwarden Secure Note är sparad och öppnad på annan enhet. Vi kontrollerade att klient-ID, klienthemlighet, scope och refresh-token i det lokala kitet matchar den använda konfigurationen efter uppladdningen. Hemligheter visas inte i rapporter eller Git.

Källan för den första piloten var den befintliga kompletta redaktionella backupen `/home/oscar/.local/share/matrik-production-backups/2026-12-10T11-11-31-258Z` (1 233 142 785 filbyte), som samtidigt är journalens skyddade driftsättningspunkt. Den lästes utan ändring. `files.tar.gz` packades upp till individuella filer i privat temporär katalog så att Restic kunde deduplicera dem. Manifestet innehåller SHA-256 för varje fil och befintliga databasavtryck.

| Mätning efter redaktionell pilot | Resultat |
| --- | ---: |
| Första verifierade snapshot | `59111da33471d51a7e630fb6c04676805bfb64aa1592021a779d63c59832f987` |
| Krypterad rå repository-storlek efter första | 622 119 269 byte |
| Andra verifierade snapshot | `5930a7d5fac3d337924df0255916382f01cf394d02e4acdb47cc346eb781d34a` |
| Krypterad rå repository-storlek efter andra | 622 199 455 byte |
| Tillväxt för andra snapshot | 80 186 byte |
| Krypterad rå repository-storlek efter separat operativ punkt | 622 303 719 byte |
| Tillväxt för operativ punkt | 104 264 byte |

Båda snapshotsen återlästes från Drive till separata temporära kataloger. Alla filer jämfördes med manifestets SHA-256. `database.dump` återställdes i den nätverksisolerade PostgreSQL-testcontainern `matrik-restore-test`; tabellantal och befintliga tillståndsavtryck stämde. `restic check --read-data` lyckades efter uppladdning. Detta provar komplett återställning av ett valt snapshot utan att hämta hela backuphistoriken. Det provar inte katastrofåterställning på en helt ny dator eller faktiska mobilers osynkade köer.

En tredje, separat operativ punkt togs från `/home/oscar/.local/share/matrik-production-backups/2026-12-09T23-00-46-149Z` (608 453 012 byte). Snapshot `84c4a21f9d6425d3e4d7a3946cb11cd91e695ffcde606b4c0c9d2045c19ed2cc` återlästes från Drive och genomgick samma fil- och databasverifiering. Den är en annan backupklass och bevisar att klassetiketterna skiljer operativ från redaktionell retention.

## Historiska data

Bytebaserad strömmande SHA-256-jämförelse av de två äldre källarkiven gav 4 597 identiska filer. `pre-etapper-2026-12-05.tgz` har 80 egna filer om totalt 7 466 465 byte; `legacy-source.tar.zst` har 83 egna filer om totalt 51 231 726 byte. Två gemensamma sökvägar har olika innehåll: `.local/meal-plan.json` och `.local/token.json` (28 518 byte i det äldre arkivet, 112 929 byte i migrationsarkivet). Namnlistorna omfattar bland annat kod, äldre privata OAuth-uppgifter och Androidprov. Alla skillnader måste klassificeras innan någon av de stora källkopiorna tas bort.

Gamla arbetskopians `.local` har 4 680 byteidentiska filer mot migrationsarkivets `.local`, ingen arkivfil saknas lokalt och en fil skiljer sig (`.local/token.json`, 1 615 byte). Sju extra lokala filer om totalt 255 563 byte är en senare WIP-patch, litet tar-arkiv, skärmbild och granskning/loggar från produktionssättningen. Den gamla `.local` är därför i huvudsak dubblerad men innehåller små unika senare filer. Den är inte produktionens aktiva datakatalog och har inte raderats.

GitHub kan återskapa versionshanterad kod och statiska resurser på känd revision. Google Drive är källa för vissa redaktionella original, men en Drive-export skyddar mot behörighets- eller kontoförlust. Publicerade Matrik-filer, databasens användar- och hushållstillstånd, privata konfigurationsfiler samt vissa äldre arbetsoriginal kan inte betraktas som återskapningsbara från GitHub eller `matrik.se`. Utvecklingsdata under `~/.matrik-development` behöver kortare historik än produktionen.

## Implementation och prov

- `backup-offsite.py`: verifierad lokal källa, filbaserad staging, krypterad Restic-backup, extern kontroll, full fil- och databasåterställning, status, klassvis kalenderretention och journalgrind för skyddade driftsättningspunkter. Håller inget lokalt uppladdningsarkiv kvar vid fel.
- `backup-local-runner.py` och `backup-instance.js`: gemensamt lås, ledigt-utrymme-kontroll, privat ofullständig katalog, atomisk publicering efter två återställningsprov, städning vid fel och efter strömavbrott. Installeras inte i aktiv produktion av denna uppgift.
- `backup-retention-plan.js`: läsbar lokal kandidatplan som bevarar senaste operativa, senaste redaktionella, journalrefererade och markerade punkter. Den utför ingen lokal radering.
- `backup-monitor.py`: felstatus först efter 48 timmar utan operativ extern backup, redaktionell backup äldre än åtta dagar eller mindre än 5 GiB ledigt. När extern retention schemaläggs kan larm för utebliven gallring aktiveras efter 35 dagar. Ingen aviseringstjänst är ännu ansluten.
- `retention-plan` mot verkligt repository var en torrkörning; skyddade snapshot behölls. Syntetiskt `retention-apply` bekräftade kalenderperioder och skyddad punkt. Inget verkligt `prune` har gjorts.
- `npm run test:full` passerade 198 tester, inklusive PostgreSQL-sviten och ny retentionkontroll. `npm run build`, Python-kompilering, skalsyntax och `git diff --check` passerade. Felprov med temporär katalog visade att ofullständig backup städas och överlappande körning avvisas.

## Öppna driftsteg

1. De äldre produktionspunkterna och migrationskällorna saknar ännu individuellt verifierade externa motsvarigheter. Se `RADERINGSKANDIDATER.md`; ingen listad kandidat får raderas nu.
2. Separat oberoende andra kopia av kritiska data återstår. En offline-disk eller separat Dropbox-repository kan användas efter att åtkomst, utrymme och återställning provats. Samma Google-konto räknas inte som oberoende.
3. Automatisk extern körning, avisering och lokal gallring är inte inkopplade, eftersom aktiv produktionsbackup enligt uppdraget inte får ändras ännu. Driftsättning kräver ny kontroll av produktionsrevision och rollbackjournal samt separat beslut.
4. Efter godkänd övergång kan lokala historiska punkter med individuell extern verifiering och tillräckligt oberoende skydd gallras enligt exakt beslutad lista. Ingen skyddad journalpunkt får flyttas medan `prod:rollback` använder dess lokala sökväg.
