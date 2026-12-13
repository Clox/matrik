# Matrik: installation, migrering och drift efter omgång D

## Extern backup under övergången

Det permanenta krypterade tvåmålsflödet, återställning och katastrofkit
beskrivs i [`backupinfrastruktur.md`](backupinfrastruktur.md). De dagliga och
veckovisa jobben skapar en lokal verifierad punkt en gång och använder sedan
`backup-multi.py` för oberoende Drive- och Dropbox-verifiering. Ett återförsök
bevarar väntande punkter och exporterar inte en ny lokal backup. Offsite-proven
startar en tillfällig unik PostgreSQL-container utan nätverk eller portar och
med databasfiler på tmpfs; de kräver ingen permanent testcontainer.
Ingen lokal driftsättningsbackup som journalen pekar på får flyttas även om
den finns i det externa repositoryt; terminalflödets förkontroll kräver dess
ursprungliga katalog som skydd för kodåtergång. Före framtida aktivering av extern retention eller
lokal gallring krävs ny granskning av återställningsprovet, skyddade punkter,
diskutrymme och den oberoende andra kopian.

## Backup vid koddriftsättning

Den normala, riskklassade koddriftsättningen från `production-action.js` kontrollerar att den journalrefererade lokala rollbackpunkten finns kvar och att både Google Drive och Dropbox har aktuella operativa och redaktionella kopior. Den skapar ingen ny fullständig export, laddar inte ned repositoryn och kör inte om fulla integritets- eller återställningsprov. Föregående verifierade webbbyggnad sparas separat så att kod kan återställas utan att återställa databasen.

Ändringar som klassas som utökad risk kräver en ny komplett redaktionell backup och kontroll av återställningsunderlaget före kodbyte. Om produktionskonfigurationen kräver extern överföring ska båda målen verifieras av den befintliga backupvägen. En normal kodändring skapar ingen ny backup, men kräver att aktuell journalrefererad lokal kodrollback och status för båda externa backupmålen passerar. Det sparas en separat tidigare byggnad så att kod kan återställas utan att återställa databasen. Detta använder befintliga tjänster och repositoryn; driftsättningskoden kör aldrig retention eller lokal radering. De dagliga/veckovisa backupjobben och deras oberoende kontroller fortsätter oförändrade.

`npm run prod:deploy` är det lokala terminalflödet. Det använder ren HEAD som mål, återanvänder `release:verify`-underlag och artefakt för exakt samma SHA, visar revisionerna och kräver att den lokala operatören skriver `DRIFTSÄTT` i en interaktiv terminal. DEV-servern, dess API och driftuttag innehåller ingen väg till detta kommando. Webben, TOTP-portalen, driftauktoritetens tjänst och extra Linux-identiteter är pausade.

Slutlig releaseverifiering körs **efter sista committen**, även när den sista ändringen bara gäller dokumentation. Kör `npm run release:verify -- --target FULL_SHA` mot ren slutlig `HEAD` och kontrollera att verifieringsunderlag och artefakt gäller samma fullständiga SHA. Varje efterföljande commit kräver en ny slutverifiering. Push efter verifieringen ändrar inte den verifierade committen.

Manuella lokala driftkommandon kräver en ren kontrollarbetskopia och interaktiv terminal:

```bash
npm run prod:deploy
npm run prod:rollback -- --target FULL_SHA --queues-clear
npm run prod:reconcile -- --target FULL_SHA --from FULL_SHA [--backup-dir PATH]
```

`prod:deploy` återanvänder testresultat och bygge för exakt målrevision och
kräver lokal inmatning `DRIFTSÄTT`. Rollback kräver att senaste journalposten
binder revisionsparet, att inga migreringar kördes, att offlineköerna granskats
och att rollbackartefaktens hash stämmer; den kräver `ROLLBACK`. Reconcile
kräver redan frisk aktiv målrevision, samma verifierade revisionspar och
artefakter samt `AVSTÄM`; den skriver bara journalen. Utökad risk kräver den
markerade kompletta backupen. Inget av kommandona återställer äldre
produktionsdata automatiskt. Kör aldrig `--simulate` i en verklig arbetskopia
och gör ingen verklig produktionsändring utan separat uttryckligt godkännande.

Kontrollera backupstatus och väntande återförsök med:

```bash
systemctl --user status matrik-backup.timer matrik-editorial-backup.timer matrik-backup-retry.timer
journalctl --user -u matrik-backup.service -u matrik-editorial-backup.service -u matrik-backup-retry.service
systemctl --user start matrik-backup-retry.service
```

Den sista raden återförsöker endast privata väntande punkter; den skapar ingen
ny lokal export. Ändra eller radera inte journalrefererad lokal backup.

## Datamodell och åtkomst

Matrik använder en egen PostgreSQL-databas. `accounts` innehåller ett stabilt Google `sub` och en separat global administratörsflagga. `households` och `memberships` styr tillgång per hushåll; en medlem kan vara ägare i ett hushåll och vanlig medlem i ett annat. `people`, `person_account_links`, `ratings` och `rating_history` bevarar fristående personposter och deras ID:n. `household_plans` innehåller ett revisionsstyrt JSONB-aggregat per hushåll för kalender, inventering, inköp, anteckningar och inställningar. `applied_operations` gör omsändning av offlineåtgärder idempotent. `invites` innehåller endast en nycklad SHA-256-digest av koden, giltighetstid och användningsstatus; `invite_attempts` begränsar försök.

Recept, ingredienser och bilder publiceras från redaktionell Google Sheets/Drive-åtkomst till `.local/published/`. Normal läsning använder den publicerade lokala kopian. Användarens Google-inloggning begär endast identitet (`openid`, `email`, `profile`) och påverkar inte redaktionens token i `.local/editorial-token.json`. Globala prisändringar och receptadministration kräver `system_admin` på servern. Hushållsägare får ingen global administratörsrätt.

PostgreSQL lyssnar enbart på `127.0.0.1` genom `deploy/postgres.compose.yml`. Databasen `matrik` och rollen `matrik_app` är separata från andra tjänsters databaser och roller. Approllen har DML-rättigheter, men ingen rätt att ändra schemat. `matrik_owner` används bara för versionsstyrda SQL-migreringar i `migrations/`.

## Ny installation i isolerad miljö

Kräver Node.js 22+, Docker Compose och lokala `pg_dump`/`pg_restore` i PostgreSQL-containern. Kopiera `.env.example` till `.env` och skapa egna, långa slumpmässiga lösenord för administratör, databasägare, approll och `MATRIK_INVITE_SECRET` (minst 32 byte; 64 hextecken rekommenderas). Lägg inte hemligheterna i Git. Sätt Google OAuth-klient, Sheet-ID och Drive-mapp-ID. Den tillåtna OAuth-redirecten ska motsvara `/auth/callback` på den lokala eller privata HTTPS-adressen. Sätt filrättigheter `0600` på `.env` och tokenfiler.

```bash
docker compose --env-file .env -f deploy/postgres.compose.yml up -d
npm ci
npm run db:provision
npm run db:migrate
npm run build
npm start
```

`db:provision` använder `MATRIK_PG_ADMIN_URL` endast för första uppsättningen. Ta bort adminanslutning och tillhörande lösenord ur den löpande tjänstens miljö efteråt. Appen använder `MATRIK_DATABASE_URL`; migreringskommandot använder `MATRIK_MIGRATION_DATABASE_URL`. Kör aldrig appen med databasägarens roll. Anslut redaktionell Google-åtkomst från en inloggad systemadministratör och publicera katalogen med administrationsvyn eller `npm run catalog:publish`. En ny användare får konto utan automatiskt hushåll.

`./start-matrik.sh --install-service` bygger, kör migreringar och installerar användartjänsten när databas och miljö redan är konfigurerade. Daglig backup av databas och publicerade filer samt veckovis full export av redaktionella Google-källor installeras som systemd-timers. Kontrollera timer och senaste lyckade körning med `systemctl --user status matrik-backup.timer matrik-editorial-backup.timer` och `journalctl --user -u matrik-backup.service -u matrik-editorial-backup.service`.

## Kontrollerad migrering från tidigare installation

1. Öppna den gamla appen på **varje använd enhet** medan den fortfarande kör den gamla servern. Vänta tills synkroniseringsikonen är borta och inga väntande ändringar visas. Kontrollera särskilt enheter som varit offline. Servern kan inte se en frikopplad enhets lokala kö. En ny klientversion stoppar användning om en äldre kö fortfarande innehåller ändringar; återgå då till gamla versionen eller återställ från den enhetens data innan bytet.
2. Stoppa gamla Matrik kortvarigt eller blockera skrivningar under slutkopieringen. Kopiera `.local/meal-plan.json`, `.local/token.json`, `.local/prices.json`, `.local/price-measures.json`, `.local/image-display.json`, `.env`, sessionfil och övriga privata filer till en privat källkopia. Ta även en full säkerhetskopia av hela gamla `.local` och behåll den orörd. Jämför filernas kontrollsummor före och efter kopieringen. Vid ny ändring efter kopieringen: avbryt och ta om källkopian.
3. Kör migreringarna i en separat databas och `npm run db:import-legacy -- --source-dir /privat/kallkopia`. Skriptet hämtar det gamla verifierade Google `sub` från tokenfilen, skapar första hushållet med det kontot som ägare och systemadministratör, och bevarar planens revision, måltids-ID:n, personer, omdömen och operations-ID:n. En andra körning med exakt samma källa gör inget. Om källfilen ändrats stoppar importen. Kopiera de gamla manuella pris- och bildfokusfilerna till samma sökvägar i den nya `.local`-katalogen. Kopiera den gamla redaktionella `.local/token.json` till `.local/editorial-token.json` med filrättighet `0600`; användarinloggningar skriver aldrig dit.
4. Publicera receptkatalogen och kör testerna nedan. Gör `npm run backup:complete` och verifiera återställningen innan produktionsservern ändras.
5. Byt först därefter tjänsten till den nya versionen. Behåll gamla filer och tidigare Git-revision som återställningsväg. Börja inte använda två serverversioner mot samma produktionsdata samtidigt.

Testkopian 2026-12-07 importerades med revision 335, 11 måltider, 10 historiska inköpsomgångar, 3 personer, 1 aktuellt omdöme, 3 omdömeshändelser och 95 tidigare operations-ID:n. Dessa tal är kontrollvärden för just den kopian; en ny produktionskopia kan vara senare.

## Säkerhetskopiering och återställning

`npm run backup:complete` skriver en privat katalog under `MATRIK_BACKUP_DEST_DIR` eller `.local/backups/complete/`. Den innehåller en PostgreSQL custom dump, tar-arkiv med `.env`, sessionsfil, prisdata och publicerad katalog, samt Sheet som XLSX och samtliga originalbilder från Drive. Manifestet innehåller SHA-256 för alla filer, databasens radräkningar och innehållsavtryck för samtliga 13 applikationstabeller. Radräkningar och innehållsavtryck tas från den återställda dumpen, så samtidiga skrivningar i live-databasen inte ger falska avvikelser. Varje körning återställer dumpen till en separat temporär databas och kontrollerar både radräkningar och innehållsavtryck innan den rapporterar lyckad backup. `node scripts/backup-instance.js` ger samma verifierade operativa backup utan separat Google-export, så daglig backup fungerar även under ett redaktionellt Google-avbrott. Testa manuellt med `npm run backup:verify -- --backup-dir /sokvag/till/backup`.

Om driftmiljön har fler privata konfigurationsfiler, ange deras relativa sökvägar i `MATRIK_BACKUP_EXTRA_FILES` som en kommaseparerad lista. Filerna måste ligga under projektkatalogen och finnas vid backup. Skriptet lägger dem i `files.tar.gz`, och verifieringen kontrollerar att de finns i arkivet. Produktionsmiljön 2026-12-07 använder detta för separata databas-, hemlighets- och systemd-filer. Håll migrerings- och administratörslösenord utanför appens löpande miljöfil; kör schemamigreringar med en separat privat miljöfil.

Backupkatalogerna innehåller hemligheter och familjedata. Förvara dem med begränsad åtkomst och kopiera regelbundet en krypterad kopia till en annan disk eller server. Anpassade sökvägar för credentials, token, sessioner, bildfokus och publicerad katalog följer med; filer utanför projektroten ligger under `external/` i backupkatalogen och ska återställas till sina konfigurerade sökvägar. Följ diskförbrukningen: bildarkivet är stort. Ta bort äldre lokala kopior först sedan en ny full kopia och en extern kopia har verifierats. Ingen automatisk gallring tar bort den enda fungerande kopian.

För återställning: stoppa `matrik.service`, ta en separat kopia av nuvarande läge, verifiera backupens manifest och återställningsprov, skapa en tom Matrik-databas med rätt ägare, kör `pg_restore` från `database.dump` med `--no-owner --no-acl`, återställ `files.tar.gz` i Matrik-roten, kör `npm run db:migrate`, kontrollera filrättigheter och starta tjänsten. Prova detta först i isolerad miljö. Full redaktionell export kan senare användas för att återställa Sheet/Drive om Google-källorna förloras; den publicerade katalogen fungerar även utan dem så länge lokala filer finns.

## Rollback efter produktionsbyte

Spara migreringstidpunkt, Git-revision och manifestet från backupen direkt före bytet. Om ett fel kräver rollback: stoppa Matrik först och låt inga nya skrivningar ske. Kontrollera båda kända enheternas offlineköer mot den nya servern; en kö på en frånkopplad enhet finns inte i databasen. Ta sedan en **ny** verifierad backup av PostgreSQL och lokala filer, även om en äldre backup redan finns. Jämför innehållsavtrycken i de två manifesten. En ändring i någon tabell innebär att ny data har skapats eller ändrats efter bytet.

Om databasen är oförändrad och båda köerna är tomma kan den äldre tjänsten återstartas med den bevarade äldre planfilen och den tidigare Git-revisionen. Om databasen har ändrats eller någon offlinekö finns kvar får den äldre tjänsten **inte** startas skrivbar mot den gamla planfilen: den kan bara representera ett hushåll och skulle dela upp användarnas ändringar i två oförenliga datakällor. Behåll den nya PostgreSQL-databasen och backupen, reparera om möjligt den nya tjänsten framåt och starta om den mot samma databas. Om tjänsten inte kan köras, håll skrivningar stängda tills en korrigering eller en kontrollerad dataexport och återimport har provats i isolerad miljö. Skriv aldrig över PostgreSQL med backupen från före bytet när den innehåller nyare data. Denna väg bevarar nya konton, hushåll, inbjudningar och planer; den äldre appen kan inte ge dem fortsatt funktionalitet under avbrottet.

## Flytt till annan server

Installera Node 22+, Docker och samma Git-revision på nya servern. Flytta den verifierade backupkatalogen säkert, skapa en ny PostgreSQL-container bunden till loopback, skapa Matrik-databas och separata roller, återställ dump och tar-arkiv enligt ovan, och sätt rätt `MATRIK_HTTPS_ORIGIN` och OAuth-redirect för den nya privata adressen. Behåll samma `MATRIK_INVITE_SECRET` så att ännu giltiga inbjudningar kan verifieras. Kör `npm run db:migrate`, `npm test` med testdatabas, `npm run build`, publicerad katalogkontroll och ett nytt återställningsprov innan trafiken flyttas. Ändra ingen publik DNS eller exponera PostgreSQL inom omgång D.

## Funktionstest och kända gränser

Kör `npm test` med `MATRIK_DATABASE_URL` pekande på **testdatabasen** och `MATRIK_INVITE_SECRET` satt. Kör därefter `npm run build`. Testa inbjudan och hushållsväxling i två separata inloggade webbläsare eller enheter. Verifiera att en användare utan medlemskap får 403 för ett annat hushålls plan, personer och inbjudningar; att en vanlig ägare får 403 på globala admin-API:er; och att medlemskap som avslutas inte kan synka en offlinekö vid återanslutning. Den helt frånkopplade enheten kan inte få information om återkallad åtkomst omedelbart. När den återansluter avvisar servern åtgärder och klienten rensar lokal hushållsdata för förlorade medlemskap.
