# Beständig utvecklingsmiljö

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
| `npm run test:full` | Skapar en unik PostgreSQL-testdatabas och kör hela Node-testsviten, därefter tas databasen bort. På Windows används `node:22-bookworm` i Docker för Unix-filrättighetssemantik. |

`npm run build` är den separata produktionsbyggkontrollen. Inloggningsuppgifter för de två syntetiska kontona finns endast i `~/.matrik-development/test-accounts.json` med privata filrättigheter. Skriv inte in dem i rapporter eller Git. Mailpit finns på `http://127.0.0.1:8026/`; meddelanden skickas bara till lokal SMTP på port 1026. Google-inloggning och redaktionell Google-åtkomst är inte simulerade; testa dem separat med riktiga testuppgifter vid behov.

API och webbsida har egna portar. Vite vidarebefordrar `/api` och `/auth` till port 4184. Vid Androidtest, kontrollera `adb devices` och kör `adb -s SERIAL reverse tcp:5184 tcp:5184` samt `adb -s SERIAL reverse tcp:4184 tcp:4184`. Öppna `http://127.0.0.1:5184/` på enheten.

## Isolering och flera worktrees

Den privata katalogen under användarens hemkatalog och Compose-volymen `matrik-development_development-db` lever vidare mellan Git-grenar och worktrees. `MATRIK_DEV_HOME` kan peka på en annan absolut katalog för en tillfällig separat miljö. Ändra då också portar i dess `config.json` **innan** första start så att miljöerna inte delar lokala portar. En körande utvecklingsserver registrerar sin arbetskopia och migrationsfingeravtryck; setup från en annan arbetskopia eller med andra migrationer stoppas. Kör `dev:stop` från den aktiva arbetskopian innan kodversionen byts.

Testdatabasen har ett slumpmässigt namn per körning och egna privata filer. Varken testsviten eller lokal reset ska använda produktionsdatabasens namn, roll eller port. Startskriptet sätter alla Matrik- och Google-variabler uttryckligen och läser inte arbetskopians `.env`.

## Katalogformat och uppdatering

Katalogpaketet innehåller `catalog.json`, `images/<sha256>`, `manifest.json`, `prices.json` och `price-measures.json`. Manifestversion 1 anger källa, importtid, antal recept/ingredienser/bildreferenser, SHA-256 för katalogen och varje unik originalfil samt kända redaktionella luckor. Bildfiler lagras efter innehållshash. Importen bygger en komplett ny katalog i en tillfällig katalog, återanvänder oförändrade lokala filer med hårda länkar och byter katalog först när all validering lyckats. Tidigare katalog återställs om bytet misslyckas. Lokala prisändringar och bildfokus ligger utanför den importerade katalogen och bevaras vid uppdatering. En ändrad katalogfil som inte matchar manifestet stoppar uppdatering.

Det publicerade API:t lämnar recept, ingredienser, relationer, texter, priser och bildvarianter. Det lämnar inte ut råa Sheet-rader och formler, tryckprofiler, kortbeskärningar eller original som inte är publicerade. De data finns i redaktionella Sheet/Drive-källor eller i en komplett redaktionell backup och ingår ännu inte i importformatet. HTTP-uppdatering kräver en autentiserad lässession; ingen produktionssession sparas i utvecklingskatalogen. Ange den för endast ett kommando i processmiljön, och låt den förfalla efteråt. En mer långsiktig läsautentisering behöver beslutas innan helt automatisk fjärruppdatering kan användas.

## Produktion

Vanlig commit, push och Git-sammanslagning startar ingen driftsättning i detta repo. Den här omgången har inte ändrat `matrik.service`, produktionskatalogen eller produktionsdata. `npm run prod:status` läser tjänstens faktiska katalog och revision; `npm run prod:check` kontrollerar att målrevisionen innehåller produktionsrevisionen och att tjänst och arbetskatalog kan verifieras. Det finns ännu inget färdigverifierat `prod:deploy` eller `prod:rollback`-kommando. En senare implementering måste följa `docs/drift-omgang-d.md`, verifiera aktiv tjänst och revision, köra Linux/PostgreSQL-test och bygge, ta och återställa en fullständig backup i provmiljö samt hantera migreringar och samtidiga driftsättningar. Kör inte produktionsbyte enbart utifrån dessa utvecklingskommandon.

Fjärråtkomst från Windows är en separat fråga. Ingen ny fjärrtjänst eller nätverksregel har införts.
