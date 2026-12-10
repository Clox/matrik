# Matrik: extern backup och återställning

## Status och gräns

Utvecklingsimplementation och Drive-pilot gjordes 2026-12-10 på grenen
`codex/matrik-backup-infrastructure`. **Aktiv produktion kör fortfarande den
tidigare automatiska backupen.** Installera inte om systemd-tjänster eller
aktivera ny lokal gallring utan separat driftbeslut. Inga gamla backupper får
tas bort utifrån enbart ett listat Restic-snapshot.

Den privata externa destinationen är
`rclone:matrik-drive:Backups/Matrik/restic`, skild från Teleletas repository.
Restic har eget starkt lösenord. Rclone-konfigurationen är en privat kopia med
egen remote-beteckning men använder samma befintliga Google OAuth-klient och
token som Teleletas Drive-remote; repositoryinnehåll och gallring är separata.
Scope är `drive.file`. Bevara samma OAuth-klient-ID vid nyauktorisering,
annars kan filer skapade med detta scope bli osynliga för den nya klienten.

Det privata återställningskitet finns på den här datorn under
`~/.config/matrik-backup/Matrik-Recovery-Kit.txt` (0600) och har enligt Oscars
bekräftelse sparats i en separat Bitwarden Secure Note samt lästs från en
annan enhet. Kitet innehåller Restic-lösenord, repositoryadress, full
rclone-konfiguration och återauktoriseringssteg. Inga hemligheter finns i Git.
Vid ändrad OAuth-token eller klientuppgift ska Bitwarden-kopian uppdateras och
provas från en annan enhet igen. Kitet får inte enbart lagras i Restic.

## Kommandon i separat utvecklingsmiljö

Sätt följande variabler i en privat shellsession; skriv inte ut deras innehåll
i loggar:

```bash
export MATRIK_RESTIC_REPOSITORY='rclone:matrik-drive:Backups/Matrik/restic'
export MATRIK_RESTIC_PASSWORD_FILE="$HOME/.config/matrik-backup/restic-password"
export MATRIK_RCLONE_CONFIG="$HOME/.config/matrik-backup/rclone.conf"
export MATRIK_RESTORE_TEST_CONTAINER=matrik-restore-test
```

`MATRIK_RESTORE_TEST_CONTAINER` måste vara en separat PostgreSQL-container,
aldrig `matrik-db`. Ett tillfälligt nätverksisolerat prov kan startas med
`docker run -d --rm --name matrik-restore-test --network none
-e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine` och stoppas efteråt.

```bash
python3 scripts/backup-offsite.py backup --backup-dir /absolut/verifierad/backup
python3 scripts/backup-offsite.py check
python3 scripts/backup-offsite.py restore-test --snapshot SNAPSHOT-ID
python3 scripts/backup-offsite.py retention-plan
python3 scripts/backup-monitor.py
```

`backup-offsite.py` läser ett tidigare verifierat lokalt Matrik-manifest,
kontrollerar dess SHA-256, packar upp `files.tar.gz` i en tillfällig privat
katalog och skickar de enskilda filerna, databasdumpen och redaktionella
originalen till Restic. Den temporära katalogen städas efter körningen.
Restic-snapshotet återläses direkt från repositoryt till en annan temporär
katalog; alla filhashar kontrolleras och `database.dump` återställs i en
temporär databas i den separata testcontainern. Den ursprungliga backupen och
produktionen ändras inte. Före tillfällig staging krävs minst 3 GiB ledigt,
eller två gånger beräknad uppackad datamängd plus 1 GiB om det är mer.
Avbrutna körningar städar sin temporära katalog; vid nästa körning tas även
egna ofullständiga temporära kataloger äldre än 24 timmar bort.

`retention-plan` är en **torrkörning** per klass (`operational` och
`editorial`) med 14 dagliga, 8 veckovisa, 12 månatliga och 2 årliga perioder.
Snapshot med taggen `deployment` undantas. Verklig gallring kräver det
separata kommandot `retention-apply`, en produktionsjournal och
`MATRIK_RETENTION_APPLY` satt till exakt repositoryadress. Det kommandot
kontrollerar att senaste aktiva driftsättningsbackup har ett skyddat externt
snapshot och kör Restic-kontroll före och efter. **Det ska inte köras på det
verkliga repositoryt som test eller före godkänd övergång.** Skydd kan upphöra
först när journalens aktuella rollbackreferens inte längre pekar på backupen,
offlineköer och data har bedömts och en ny fungerande återställningspunkt är
verifierad. Gamla skyddade lokala mappar frigörs aldrig automatiskt.

`backup-local-runner.py` är den framtida gemensamma ingången för manuell och
schemalagd lokal backup. Den använder `flock`, kontrollerar ledigt utrymme
(minst 5 GiB eller dubbla största tidigare backupen), skapar en unik
`.incomplete-*`-katalog och städar den vid fel. Vid nästa körning städas även
ofullständiga kataloger som är äldre än 24 timmar efter exempelvis strömavbrott.
`MATRIK_BACKUP_LOCAL_CAP_GIB` kan sätta ett övre tak för befintliga och nästa
beräknade lokala backup tillsammans. Lämna det osatt tills den gamla lokala
historiken har migrerats; om skyddade punkter gör att taket överskrids stoppar
ny körning utan att ta bort en fungerande backup.
`backup-instance.js` publicerar
den slutliga backupmappen först efter två befintliga återställningskontroller.
Ingen automatisk lokal gallring är aktiverad i utvecklingskoden under
övergången. `backup-retention-plan.js` visar vilka ordinarie mappar som kan
bli kandidater när extern verifiering och separat raderingsbeslut finns; den
bevarar senaste operativa, senaste redaktionella, ofullständiga, markerade och
journalrefererade mappar.

## Återställning efter total datorförlust

1. Öppna Matrik Recovery Kit i Bitwarden från en annan enhet. Installera
   Restic, rclone, Docker och Node.js 22+ på ny dator. Klona exakt önskad
   Matrik-revision från GitHub.
2. Återskapa privat `rclone.conf` och Restic-lösenordsfil med rättigheter 0600.
   Använd samma OAuth-klient-ID. Om token inte längre fungerar, återauktorisera
   `matrik-drive` med den klientens ID och hemlighet enligt kitet.
3. Sätt de tre repositoryvariablerna ovan. Kör `restic snapshots` och
   `restic check --read-data`. Välj ett komplett redaktionellt snapshot och
   kör `backup-offsite.py restore-test` mot en separat testcontainer.
4. Återställ önskat snapshot till en privat tom katalog med `restic restore
   SNAPSHOT-ID --target /privat/restore`. Snapshotets `manifest.json` listar
   filhashar. `files/` innehåller tidigare `files.tar.gz` uppdelat i filer,
   `database.dump` är den konsistenta PostgreSQL-dumpen och `editorial/`
   innehåller arbetsbok och Drive-original. Följ sedan återställningsordningen
   i `docs/drift-omgang-d.md`; starta inte en skrivbar app innan databas,
   filhashar, behörigheter, revision och offlineköer har bedömts.

## Övervakning och andra kopian

`backup-monitor.py` ger status 0 när en operativ extern backup lyckats senaste
48 timmarna, den redaktionella är högst 8 dagar gammal
och minst 5 GiB är ledigt. Den returnerar felstatus först när ett problem är
varaktigt eller diskutrymmet kritiskt; enstaka misslyckade återförsök ger
inget eget larm. Status sparas privat i
`~/.local/share/matrik-offsite/status.json`. **Ingen fristående
aviseringstjänst har aktiverats** medan den aktiva produktionsbackupen ska
vara oförändrad. Koppla senare monitorns felstatus till systemd/extern
övervakning och prova leverans till Oscar även när datorn är avstängd.
Efter att extern gallring schemalagts kan
`MATRIK_RETENTION_MONITOR_ENABLED=1` aktivera larm när ingen gallring lyckats
på 35 dagar.

En andra oberoende kopia av kritiska data återstår. En krypterad offline-disk
eller separat Dropbox-repository kan användas, men samma lokala disk eller
samma Google-konto räknas inte som oberoende. Inga nya betaltjänster behövs
för den verifierade Google Drive-piloten.
