# Beständig utvecklingsmiljö

## Backupövergång #74

Den externa Restic-piloten och återställningsordningen finns i
[`backupinfrastruktur.md`](backupinfrastruktur.md). Den nya koden för låst
lokal backup och filbaserad extern backup finns endast i utvecklingsgrenen
tills ett separat produktionsbeslut fattas. `prod:deploy` och `prod:rollback`
använder fortfarande befintliga lokala verifierade backupkataloger och deras
skyddsmarkörer. En extern återställningspunkt ersätter inte dessa sökvägar i
nuvarande driftsättningsjournal.

## Läget på Lenovard den 10 december 2026

Utvecklingskopian `/home/oscar/projects/matrik` är skild från tjänstens katalog `/home/oscar/projects/matrik-production`. `matrik.service` körde revision `680217e` från produktionskatalogen när detta arbete påbörjades. Produktionsdatabasen använder port 55433. De nya lokala kommandona använder en annan PostgreSQL-instans på port 55434 och en privat datakatalog under `~/.matrik-development`. Varken `.env` i arbetskopian eller produktionens miljöfil används av kommandona.

Windowsmiljön som beskrivits tidigare, med 76 recept och testkonton under `.local/install-image-test/production-copy/`, fanns inte på den här Linuxarbetskopian. På Lenovard importerades **enbart den publicerade katalogen** från produktionskatalogens `.local/published/`. Inga produktionskonton, hushåll, sessioner eller OAuth-uppgifter kopierades.

## Kommandon

Kräver Node.js 22 eller senare och Docker Compose. Kör från en utvecklingsarbetskopia:

| Kommando | Verkan |
| --- | --- |
| `npm run dev:setup` | Installerar npm-beroenden vid behov, startar separat PostgreSQL 17 och Mailpit, migrerar den lokala databasen och skapar två beständiga syntetiska konton och hushåll. Kan köras om. |
| `npm run dev:start` | Kör setup och startar API på `127.0.0.1:4184` och Vite på `127.0.0.1:5184` utan att nollställa data. |
| `npm run dev:status` | Visar kodkatalog, revision, processer, portar och katalogstatus utan lösenord. |
| `npm run dev:stop` | Stoppar de egna processerna och Compose-tjänsterna men bevarar volymer och filer. |
| `npm run dev:reset -- --plans` | Återställer endast de två syntetiska hushållens planer och skapar en ny exempelplan. Konton, katalog och bilder bevaras. |
| `npm run catalog:import -- /absolut/sökväg` | Validerar och importerar ett publicerat katalogpaket med `catalog.json` och `images/`. |
| `npm run catalog:update -- https://matrik.se` | Läser befintligt katalog-API och bild-API. Kräver en tillfällig autentiserad lässession i `MATRIK_CATALOG_COOKIE`; kommandot skriver aldrig till källan. |
| `npm run catalog:export -- MÅL [PUBLICERAD_KATALOG [REDAKTIONELL_BACKUP]]` | Skapar ett portabelt, verifierat paket av publicerad katalog och befintlig redaktionell Sheet/Drive-export. Utan sista argument används `exportEditorial` och redaktionell Google-åtkomst. |
| `npm run test:full` | Skapar en unik PostgreSQL-testdatabas och kör hela Node-testsviten, därefter tas databasen bort. På Windows används `node:22-bookworm` i Docker för Unix-filrättighetssemantik. |
| `npm run prod:status` / `npm run prod:check` | Läser aktiv Linux-tjänst, arbetskatalog, revision och kodhistorik. Ändrar inte produktion. |
| `npm run prod:deploy -- --target SHA --confirm SHA` | Kör det uttryckligt beställda produktionsflödet, med extra `MATRIK_PRODUCTION_ACTION=deploy:SHA`. |
| `npm run prod:rollback -- --target SHA --confirm SHA --queues-clear` | Gör kodåtergång endast efter kontroll av offlineköer och jämförelse av ny verifierad backup med backupen före bytet; kräver `MATRIK_PRODUCTION_ACTION=rollback:SHA`. |

`npm run build` är den separata produktionsbyggkontrollen. Inloggningsuppgifter för de två syntetiska kontona finns endast i `~/.matrik-development/test-accounts.json` med privata filrättigheter. Skriv inte in dem i rapporter eller Git. Mailpit finns på `http://127.0.0.1:8026/`; meddelanden skickas bara till lokal SMTP på port 1026. Google-inloggning och redaktionell Google-åtkomst är inte simulerade; testa dem separat med riktiga testuppgifter vid behov.

API och webbsida har egna portar. Vite vidarebefordrar `/api` och `/auth` till port 4184. Vid Androidtest, kontrollera `adb devices` och kör `adb -s SERIAL reverse tcp:5184 tcp:5184` samt `adb -s SERIAL reverse tcp:4184 tcp:4184`. Öppna `http://127.0.0.1:5184/` på enheten.

## Isolering och flera worktrees

Den privata katalogen under användarens hemkatalog och Compose-volymen `matrik-development_development-db` lever vidare mellan Git-grenar och worktrees. `MATRIK_DEV_HOME` kan peka på en annan absolut katalog för en tillfällig separat miljö. Ändra då också portar i dess `config.json` **innan** första start så att miljöerna inte delar lokala portar. En körande utvecklingsserver registrerar sin arbetskopia och migrationsfingeravtryck; setup från en annan arbetskopia eller med andra migrationer stoppas. Kör `dev:stop` från den aktiva arbetskopian innan kodversionen byts.

Testdatabasen har ett slumpmässigt namn per körning och egna privata filer. Varken testsviten eller lokal reset ska använda produktionsdatabasens namn, roll eller port. Startskriptet sätter alla Matrik- och Google-variabler uttryckligen och läser inte arbetskopians `.env`.

## Ny dator och katalogformat

Klona den överenskomna utvecklingsgrenen och kontrollera att den innehåller känd produktionsrevision. Installera Node.js 22+, npm och Docker Compose. Kör `npm ci`, `npm run dev:setup`, därefter `npm run dev:start`. Setup skapar endast syntetiska konton och en separat databas. Lägg ett verifierat katalogpaket på en privat lokal sökväg och kör `npm run catalog:import -- /absolut/paket`. För den publicerade nivån räcker även en katalog med `catalog.json` och `images/`. Kontrollera `dev:status`, frontend, `/api/status`, inloggning och ett recept med originalbild. Kopiera aldrig produktionskonton, sessioner, OAuth-token eller databasen till utvecklingsmiljön.

Den importerade appkatalogen innehåller `catalog.json`, `images/<sha256>`, `manifest.json`, `prices.json` och `price-measures.json`. Manifestversion 1 anger källa, importtid, antal recept/ingredienser/bildreferenser, SHA-256 för katalogen och varje unik originalfil samt kända redaktionella luckor. Bildfiler lagras efter innehållshash. Importen bygger en komplett ny katalog i en tillfällig katalog, återanvänder oförändrade lokala filer med hårda länkar och byter katalog först när all validering lyckats. Tidigare katalog återställs om bytet misslyckas. Lokala prisändringar och bildfokus ligger utanför den importerade katalogen och bevaras vid uppdatering. En ändrad katalogfil som inte matchar manifestet stoppar uppdatering.

Det portabla kompletta paketet (version 2) innehåller `package.json`, `published/` och `editorial/`. Den senare använder exakt samma `recipes.xlsx`, `images/<Drive-ID>` och metadata som `backup:complete`; exporten kompletterar äldre backuper med SHA-256 i paketkopian. Arbetsboken bevarar alla Sheet-flikar, inklusive korttexter och bildbeskärningar. Drive-originalen bevaras byte för byte. Tryckprofiler och renderingskod ligger i Git (`shared/print-profile.js`, `scripts/export-print-deck.js`), så paketet behöver ingen parallell profilmodell. Import lägger arbetsboken och originalen under `~/.matrik-development/published/editorial/`. Den befintliga adminservern och `print:deck` använder fortfarande Google live; paketet är ett fullständigt lokalt underlag för vidare utveckling, inte en simulerad Google-tjänst. Backupens databasdump, privata konton och token ingår aldrig i katalogpaketet.

Den äldre projektkatalogen `.local` i utvecklingsarbetskopian avvecklades efter
separat fullständig extern återställningskontroll 2026-12-11. Den beständiga
utvecklingsmiljön ligger fortsatt under `~/.matrik-development`. En ny
`print:deck`-körning får skapa en **ny** privat `.local/print` i aktuell
arbetskopia. Äldre tryckartefakter och historiska inloggningsuppgifter ska
återhämtas från de skyddade externa `legacy-local`-snapshoten endast vid
uttryckligt behov; förvara eller skriv aldrig ut hemligheterna i Git.

Fjärruppdatering kräver en tillfällig autentiserad cookie i processmiljön. Använd en giltig lässession för endast kommandot, exempelvis via en tillfällig privat shellvariabel; spara den inte i `.env`, katalogen, Git eller rapporter. Koden gör bara GET mot `/api/catalog` och `/api/recipes/:id/images/:variantId`, följer inga omdirigeringar, och kräver HTTPS. `MATRIK_CATALOG_ALLOW_LOCAL_HTTP=1` tillåter enbart loopback för isolerade tester. Bildens ETag kontrolleras mot den tidigare katalogen eller `~/.matrik-development/catalog-cache/`, som bara innehåller innehållshashade original och metadata. Varje färdig bild lagras där innan nästa hämtas; avbrott kan återupptas utan ny överföring av oförändrade original. Katalogen läses igen före byte så att en källa som ändras mitt under hämtningen avbryter uppdateringen. Lokalt ändrat kataloginnehåll stoppar bytet.

Det publicerade API:t lämnar recept, ingredienser, relationer, texter, priser, bildvarianter och visningsfokus. Det lämnar inte ut råa Sheet-rader, formler eller Drive-original som saknas i publiceringen. Dessa följer med det kompletta paketet från befintlig redaktionell export. Ingen ny produktions-API har införts. En långsiktig icke-sessionbaserad läsautentisering är inte beslutad; automatisk schemalagd hämtning från matrik.se stöds därför inte.

## Produktion och säker kodåtergång

Vanlig commit, push och Git-sammanslagning startar ingen driftsättning i detta repo. `prod:status` och `prod:check` är läsbara. För en **uttrycklig beställning**, kontrollera server, aktiv process, arbetskatalog, revision, remote och ändringar på nytt. Kör på verifierad Linuxserver från utvecklingskopian med exakt pushad målrevision; `prod:deploy` kräver två oberoende explicita markörer (`--confirm SHA` och `MATRIK_PRODUCTION_ACTION=deploy:SHA`). Ett separat kataloglås avvisar parallella körningar. Kommandot kör full Linux/PostgreSQL-svit och bygge, beställer befintlig komplett redaktionell backup via systemd, kontrollerar återställningen igen och håller undan backupen från gallring. Därefter stoppas tjänsten, koden byts, `npm ci` och bygge körs i produktionskatalogen, tjänsten startas och faktisk revision, processkatalog, webb, API och databas kontrolleras. HTTP-kontrollerna väntar upp till 30 sekunder på att tjänsten ska börja lyssna. Fel före start utan migration försöker återställa tidigare kod. Vid fel efter start avbryts automatisk återgång för att skydda eventuella nya skrivningar.

Nya migrationsfiler kräver `--migration-assessment /privat/bedomning.json` med exakt `from`, `to`, `files` (samma ordning som Git-diffen) och `backwardCompatible: true` efter separat teknisk granskning. Ändrade eller borttagna migrationer avvisas. Den nya migrationen körs transaktionellt med produktionsägarens separata miljöfil efter verifierad backup och före kodbyte. En misslyckad migration stoppar bytet. Bedömningen är ett manuellt ansvar; kommandot kan inte bevisa semantisk bakåtkompatibilitet.

Om kommandot avbryts **efter** tjänststart men målrevisionen faktiskt körs, gör ingen automatisk rollback. Kontrollera tjänst, processkatalog, revision, webb, API, databas och backup. En saknad åtgärdsjournal kan därefter stämmas av med `MATRIK_PRODUCTION_ACTION=reconcile:MÅL_SHA node scripts/production-action.js reconcile --target MÅL_SHA --confirm MÅL_SHA --from TIDIGARE_SHA --backup-dir ABSOLUT_BACKUPKATALOG`. Avstämningen kräver verifierad produktionsrevision och backup, tom eller annan senaste journalpost samt inga migreringar; den ändrar endast journalen. Använd den aldrig för att dölja ett faktiskt driftfel.

`prod:rollback` är bara för den senast registrerade driftsättningen. Den kräver samma exakta markörer, `--queues-clear` efter faktisk kontroll av frånkopplade enheter och en ny komplett backup. Databasens 15 tabellavtryck, lokalt arkiverade filer och externa backupfiler jämförs mot backupen före bytet. En skillnad eller migration stoppar automatisk kodåtergång; ingen äldre databas återställs automatiskt. Vid lika data återinstalleras tidigare kod och driftkontrollerna upprepas. Backupmappen och åtgärdsloggen är privata. Simuleringsläget (`--simulate SÖKVÄG`) accepterar endast en markerad katalog under systemets temporära katalog, avvisar symboliska länkar för statusfilerna och använder en helt separat adapter utan `systemctl`, Docker, produktionsbackup eller produktionsarbetskopia.

Fjärråtkomst från Windows är en separat fråga. Ingen ny fjärrtjänst eller nätverksregel har införts.
