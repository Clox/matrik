# Matrik – överlämning 2026-12-13

Läs först denna fil, sedan [`AGENTS.md`](../../AGENTS.md),
[`drift-omgang-d.md`](../drift-omgang-d.md) och
[`backupinfrastruktur.md`](../backupinfrastruktur.md).

## Revisioner och miljö

- DEV-gren: `codex/matrik-shopping-hierarchy`; full aktuell SHA fås med
  `git rev-parse HEAD`. Produktionsverktygens pushade hotfix är
  `codex/matrik-backup-restore-hotfix` på
  `4dee47c30b084cec1494a4db0c13e932c04fd034`.
- Produktionsappen kör fortsatt `fb306f5ed5c16dfd59a776909ce0c334895100e9`.
  Hotfixen ändrade bara backupskript och dokumentation; ingen appkod byttes
  eller startades om.
- Linux/Node 22.21.1. DEV: `/home/oscar/projects/matrik`, webb `127.0.0.1:5184`,
  API `127.0.0.1:4184`, Mailpit `127.0.0.1:8026`, databas
  `127.0.0.1:55434/matrik_dev`, privat HTTPS `:8444`. Isolerad DEV-API svarar
  200 men har ingen OAuth/Drive-konfiguration.
- PROD: `/home/oscar/projects/matrik-production`, `matrik.service`, publik
  `https://matrik.se/`, API `127.0.0.1:4173`, PostgreSQL `matrik-db` på
  `127.0.0.1:55433`, databas `matrik`. Kontrollerna gav HTTP 200 och `SELECT 1`.
- `.local/environment.md` finns inte. Ovanstående verifierade, icke-hemliga
  miljövärden är därför samlade här. Privata runtime-, OAuth- och backupfiler
  ligger utanför Git med åtkomstläge `0600`; lokala backupkataloger har `0700`.

## Backupincident och aktuellt läge

- Felet 13 dec 12:59–13:15 CET kom från fast `matrik-restore-test` som saknades.
  Docker startade om 12:55; containern ägdes inte av systemd och den manuella
  `docker run --rm`-vägen saknade återstart. Det fasta namnet tillät även
  kollisioner utanför det gemensamma låset.
- `backup-offsite.py` skapar nu per kontroll en unik container från pinnad
  PostgreSQL-image; nätverk `none`, inga portar/volymer, data på tmpfs,
  readinesskontroll och säker borttagning. Endast egna etiketterade rester
  städas efter avbrott; överlappande jobb avvisas av gemensamt lås.
- Operativ punkten `2026-12-12T23-00-35-084Z` återanvändes och verifierades hos
  båda målen. Senaste redaktionella punkten
  `2026-12-13T12-04-22-384Z` återanvändes utan uppladdning. Manifest-SHA:
  `7dc0441c5c6647fab3101e625ef933602523cd45256bf19c9e4f7a0d2037f0bb`.
  Drive-ID `ef03c823ff754ceb92ad8be74c692b45f46e14aba113f7e08d4722b59ffcb283`;
  Dropbox-ID `89ec5b6811eb0a25faa60319e853984337177747d85b85f6f3243c5e5decff28`.
  Filer, databasräkningar och innehållsavtryck passerade. Väntemarkören är borta.
- Retrytjänsten avslutades med status 0. Inga backup-/driftprocesser, lås eller
  testcontainrar är kvar. Inga retentioner eller raderingar kördes. Journalens
  rollbackbackup `2026-12-12T10-28-20-663Z` och backupen från 13 dec bevaras.
- `npm run prod:check` passerar efter att den pushade produktionshotfixen
  införlivats i DEV. Den produktiva appen är fortfarande `fb306f5`; backupkoden
  i produktionsarbetskatalogen är `4dee47c`. Produktionssättning eller rollback
  har inte körts.

## Fortsättning och gränser

- Privata miljöfiler, målkonfigurationer och credentials ligger utanför Git
  med läge `0600`; produktionsbackuper har läge `0700`. Inga hemligheter eller
  användardata lades i Git.
- Kör `release:verify` först efter sista committen, inklusive dokumentation;
  verifieringsunderlag/artefakt ska avse exakt `HEAD`. Ingen commit efteråt utan
  en ny verifiering. Underlaget finns privat i `.local/verified-releases/`.
- Webbdriftsättning, TOTP, driftauktoritet, extra Linux-identiteter och
  DEV-knappen är pausade. Quire-statusar ändrades inte. Ingen app-release gjordes;
  behåll PROD på `fb306f5` tills separat uttryckligt godkännande.
