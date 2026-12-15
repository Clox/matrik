# Beständig utvecklingsmiljö

## Backupövergång #74

Backupmål, återställningsordning och historik finns i
[`backupinfrastruktur.md`](backupinfrastruktur.md). Produktionsflödet behåller
den journalrefererade lokala rollbackpunkten. Vid utökad risk skapar
`prod:deploy` dessutom en ny komplett redaktionell backup och kräver att samma
punkt verifieras hos både Google Drive och Dropbox. Kör aldrig
`retention-apply` som test mot det verkliga repositoryt.

## Läget på Lenovard den 15 december 2026

Utvecklingskopian `/home/oscar/projects/matrik` på branchen `codex/matrik-shopping-hierarchy` är skild från tjänstens produktionskatalog `/home/oscar/projects/matrik-production`. Efter hushållsreleasen kör den aktiva användartjänsten `matrik.service` produktionens revision `bdb01461e1a082f84f32eb9de6390fae271cb6d6` från produktionskatalogen. DEV kör `matrik-dev.service` med en separat databas. Efter att utvecklingsgrenen fast-forwardats till den integrerade revisionen startades DEV-tjänsten om; slutkontrollen visade arbetskopia och aktiv DEV-kod på `77b075c64b6b411a7fd00e92f34eb26f9269360e`. Webben svarade `200` på `127.0.0.1:5184/` och API:t svarade `200` på `127.0.0.1:4184/api/status`. PostgreSQL och Mailpit var friska och den privata datakatalogen bevarades. Produktionsdatabasen använder loopback-port 55433. DEV använder PostgreSQL-port 55434 och en privat datakatalog under `~/.matrik-development`. DEV-starten läser inte arbetskopians `.env` eller produktionens miljöfil. Tjänsterna kör under samma Linux-konto, men DEV-tjänstens systemd-mount-namespace gör produktionskatalogen otillgänglig för DEV-processerna. DEV:s applikationsroll har bara behörighet i `matrik_dev`.

Windowsmiljön som beskrivits tidigare, med 76 recept och testkonton under `.local/install-image-test/production-copy/`, fanns inte på den här Linuxarbetskopian. På Lenovard importerades **enbart den publicerade katalogen** från produktionskatalogens `.local/published/`. Inga produktionskonton, hushåll, sessioner eller OAuth-uppgifter kopierades.

## Kommandon

Kräver Node.js 22 eller senare och Docker Compose. Kör från en utvecklingsarbetskopia:

| Kommando | Verkan |
| --- | --- |
| `npm run dev:setup` | Installerar npm-beroenden vid behov, startar separat PostgreSQL 17 och Mailpit, migrerar den lokala databasen och skapar två beständiga syntetiska konton och hushåll. Kan köras om. |
| `npm run dev:start` | På Linux med installerad tjänst startar `matrik-dev.service` i dess avgränsade systemd-mount-namespace. Annars kör kommandot setup och startar API på `127.0.0.1:4184` och Vite på `127.0.0.1:5184` utan att nollställa data. Vite laddar om frontendändringar och Node watch startar om API:t när serverfiler ändras. |
| `npm run dev:service:install` | Installerar och aktiverar användartjänsten `matrik-dev.service` för automatisk start. Hämtar Tailscale-värdnamnet och förbereder Vite/API för den privata HTTPS-adressen. Starta tjänsten separat efter installation. |
| `systemctl --user start matrik-dev.service` / `stop` / `status` | Startar, stoppar eller visar status för den automatiska DEV-tjänsten. Stopp bevarar databasvolym och lokala data. |
| `journalctl --user -u matrik-dev.service -f` | Följer DEV:s uppstarts- och utvecklingslogg. |
| `npm run dev:status` | Visar kodkatalog, revision, processer, portar och katalogstatus utan lösenord. |
| `npm run dev:stop` | Stoppar de egna processerna och Compose-tjänsterna men bevarar volymer och filer. |
| `npm run dev:reset -- --plans` | Återställer endast de två syntetiska hushållens planer och skapar en ny exempelplan. Konton, katalog och bilder bevaras. |
| `npm run catalog:import -- /absolut/sökväg` | Validerar och importerar ett publicerat katalogpaket med `catalog.json` och `images/`. |
| `npm run catalog:update -- https://matrik.se` | Läser befintligt katalog-API och bild-API. Kräver en tillfällig autentiserad lässession i `MATRIK_CATALOG_COOKIE`; kommandot skriver aldrig till källan. |
| `npm run catalog:export -- MÅL [PUBLICERAD_KATALOG [REDAKTIONELL_BACKUP]]` | Skapar ett portabelt, verifierat paket av publicerad katalog och befintlig redaktionell Sheet/Drive-export. Utan sista argument används `exportEditorial` och redaktionell Google-åtkomst. |
| `npm run test:full` | Skapar en unik PostgreSQL-testdatabas och kör hela Node-testsviten, därefter tas databasen bort. På Windows används `node:22-bookworm` i Docker för Unix-filrättighetssemantik. |
| `npm run prod:status` / `npm run prod:check` | Läser aktiv Linux-tjänst, arbetskatalog, revision och kodhistorik. Ändrar inte produktion. |
| `npm run release:scope -- --from PROD_SHA` | Visar antal commits, ändrade filer, tillägg/borttagningar och riskklass mot aktuell produktionsrevision. Körs före releaseverifiering; avgränsa releasen om listan innehåller orelaterade ändringar. |
| `npm run release:verify -- --target FULL_SHA` | Kör full Linux/PostgreSQL-testsvit, backupverktygstester, produktionsbygge och runtime-installation för exakt ren HEAD; skriver privat, hashverifierat releaseunderlag. Körs efter sista committen. |
| `npm run prod:deploy` | Använder pushad, ren HEAD och dess verifierade underlag. Kontrollerar aktuell produktion, migreringar, backup och diskutrymme och kräver lokal `DRIFTSÄTT` innan byte. Körs utan argument från den committade releasekopian. |
| `npm run prod:rollback -- --target FULL_SHA --queues-clear` | Gör kodåtergång först efter kontroll av offlineköer och vid utökad risk ny verifierad backup som matchar aktuell data; kräver lokal `ROLLBACK`. Produktionsdata återställs inte. |
| `npm run prod:reconcile -- --target FULL_SHA --from FULL_SHA [--backup-dir PATH] [--migration-assessment PATH]` | Journalför en redan aktiv och frisk release efter hashkontroll och lokal `AVSTÄM`. Med redan körda migreringar krävs exakt privat migreringsbedömning, verifierad databasstatus och en ny komplett backup som återställningsverifieras hos båda leverantörerna. |

`release:verify` är ett lokalt verifieringsunderlag, inte en separat signerande verifieraridentitet. `prod:deploy` kontrollerar exakt Git-SHA, ren arbetskopia, verifieringsresultat och hash för varje artefaktfil på nytt. Underlaget är fortfarande skyddat av Oscars lokala kontobehörighet och saknar separat signerad attestering. Inloggningsuppgifter för de två syntetiska kontona finns endast i `~/.matrik-development/test-accounts.json` med privata filrättigheter. Skriv inte in dem i rapporter eller Git. Mailpit finns på `http://127.0.0.1:8026/`; meddelanden skickas bara till lokal SMTP på port 1026. Google-inloggning och redaktionell Google-åtkomst är inte simulerade; testa dem separat med riktiga testuppgifter vid behov.

På DEV:s inloggningssida finns även en väljare för **Testadministratör** och **Testmedlem**. Valet loggar in direkt med det valda syntetiska kontot och skapar en vanlig DEV-session. Funktionen visas bara i Vites utvecklingsläge och när API:t har DEV-markören; API-routen monteras då separat från PROD och kontrollerar att databasen faktiskt är `matrik_dev` med rollen `matrik_dev_app`, samt att kontot fortfarande är ett aktivt testkonto med rätt roll. Tailscale-medlemmar som når DEV kan välja även testadministratören, så håll tailnet-åtkomsten begränsad till dina egna enheter.

### Adresser, privat HTTPS och tjänster

| Miljö | På serverdatorn | Från mobil eller annan dator |
| --- | --- | --- |
| DEV | `http://127.0.0.1:5184/` eller den privata HTTPS-adressen nedan | `https://lenovard.tailc13527.ts.net:8444/` när enheten är ansluten till samma Tailscale-nätverk |
| PROD | `https://matrik.se/`; lokalt API/webb finns på `http://127.0.0.1:4173/` | `https://matrik.se/` |

DEV:s Vite- och API-processer binder endast till loopback: webb `127.0.0.1:5184`, API `127.0.0.1:4184`. PostgreSQL 17 körs separat via Docker Compose på `127.0.0.1:55434`, databasen `matrik_dev` och rollerna `matrik_dev_owner`/`matrik_dev_app`. Mailpit är lokal på SMTP `127.0.0.1:1026` och webbgränssnitt `127.0.0.1:8026`. Produktions-API:t kör från `/home/oscar/projects/matrik-production` på `127.0.0.1:4173`; dess separata PostgreSQL-instans använder port 55433. Tailscale Serve vidarebefordrar privata HTTPS-portar 8444 → DEV-webb 5184 och 8443 → PROD-webb 4173. Båda visas av Tailscale som **tailnet only**. Inga DEV-portar öppnas på hemnätverkets gränssnitt.

På den här datorn innehåller tailnet just nu bara ditt användarkonto och dina anslutna enheter. Tailscale-appen måste vara installerad och inloggad på mobilen eller den andra datorn; USB behövs inte. Tailscale Serve låter bara tailnet-enheter nå tjänsten och tillämpar tailnetets åtkomstregler ([Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve)). Granska åtkomstreglerna igen om fler personer eller identiteter läggs till i tailnet. Om datorns Tailscale-värdnamn ändras, kör `npm run dev:service:install` igen och uppdatera DEV-länken i appen. Vite godkänner bara det konfigurerade värdnamnet och använder WSS för HMR via HTTPS ([Vite server options](https://v6.vite.dev/config/server-options)). HTTPS gör adressen till en säker webbläsarkontext; webbläsare som stöder kamera-API:t kan då be om kameraåtkomst, som användaren godkänner separat för DEV-origin ([MDN: getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)).

`dev.matrik.se` är inte konfigurerad. Den skulle kräva ändringar i extern DNS och en uttryckligt vald åtkomstkontroll, därför används den privata Tailscale-adressen tills ett separat beslut fattas. För Android via USB finns fortfarande alternativet: kontrollera `adb devices`, vidarebefordra `tcp:5184` och `tcp:4184` och öppna `http://127.0.0.1:5184/`. Det behövs inte för Tailscale-adressen.

Kör `npm run dev:service:install` en gång från den avsedda DEV-arbetskopian. Aktivera därefter tjänsten med `systemctl --user start matrik-dev.service`. Tjänsten är aktiverad i användarens systemd och `loginctl`-linger är på, vilket låter den starta även före interaktiv inloggning. Den startar bara DEV-databasen/Mailpit och kod från DEV-katalogen. Vite hanterar frontendens automatiska omladdning; `node --watch server/index.js` startar om DEV-API:t vid ändringar i dess importerade serverkod. Systemd startar om DEV-supervisorn om den avslutas oväntat. Dessa processer har ingen anslutning till PROD:s databas eller tjänst.

Tailscale Serve-konfigurationen är en separat maskininställning. Den aktuella routen för DEV är `tailscale serve --bg --https=8444 http://127.0.0.1:5184`; den befintliga PROD-routen på 8443 lämnas orörd. Inspektera med `tailscale serve status`. Stoppa DEV med `systemctl --user stop matrik-dev.service` eller `npm run dev:stop`; detta bevarar utvecklingsdata och Docker-volymer.

### Visuell och lokal dataseparation

DEV lägger en fast orange **DEV · Utvecklingsmiljö · testdata**-rad ovanför appen och en länk tillbaka till PROD. Fliknamn, favicon, installationsnamn och separat ikon visar också DEV. PWA-manifestet heter **Matrik DEV**, använder sin befintliga manifestidentitet `/` på DEV-origin och självassocierar installationskontrollen med DEV-manifestets separata URL. Den skilda DEV-originen gör installationen separat från PROD utan att byta identitet för en redan installerad DEV-app. DEV registrerar sin service worker på en separat skript-URL och använder egna cache-prefix, IndexedDB-databasen `matrik-dev-offline-v1` och DEV-origin. PROD behåller `Matrik`, ordinarie favicon/manifest, cache-prefix och IndexedDB-namn. Webbläsarens origin-isolering håller även service worker, Cache Storage, localStorage och installerad PWA skilda mellan `matrik.se` och Tailscale-värdnamnet. Länken från PROD till DEV visas bara för systemadministratörer. Vanliga PROD-användare ser den inte. Länkarna navigerar mellan två origins och växlar aldrig API eller databas inne i samma instans.

Utvecklingsstarten använder en slumpmässig separat databashemlighet och applikationsroll, privat filkatalog, syntetiska testkonton och lokal Mailpit. Den rensar `MATRIK_*`- och Google-variabler ur den ärvda processen och sätter DEV-anslutningen uttryckligen. På den här Linuxdatorn döljer systemd dessutom hela `/home/oscar/projects/matrik-production` för DEV-tjänsten med `InaccessiblePaths`; `npm run dev:start` använder tjänsten när den är installerad. PostgreSQL/Compose publicerar bara DEV-port 55434 på loopback. `dev:status` visar aktuell katalog, revision, databasadress och portar utan lösenord. Ändra inte dessa spärrar för att testa mot produktionsdata.

## Normalt utvecklings- och publiceringsflöde

1. Be Codex ändra funktionen i den överenskomna utvecklingsbranchen. Kontrollera branch, produktionsrevision och remote innan implementation; befintliga utvecklingsdata och ocommittade ändringar bevaras.
2. Codex kör relevanta funktionella tester och granskar visuella ändringar i DEV. Kontrollera vid behov `npm run dev:status` och `journalctl --user -u matrik-dev.service -f`.
3. Granska och godkänn färdig ändring separat. Därefter kan grenen pushas enligt uppdraget; commit och push startar aldrig publicering.
4. `npm run release:verify -- --target FULL_SHA` kör verifiering och bygger artefakten för exakt revision. Upprepad verifiering återanvänder giltigt underlag och bygger inte om.
5. Efter separat godkännande av ändringen och push till origin kör Oscar `npm run prod:deploy` från den rena kopian. Kommandot visar produktions- och målrevision, kontrollerar driftgrindar och väntar på lokal `DRIFTSÄTT`-bekräftelse. DEV-knapp, DEV-API och socketväg är bortkopplade.

## Pausad webbaserad driftbehörighet (#78)

Den tidigare webbportalen, signerade verifierarleveransen, TOTP-godkännandet, root-hjälparen och utkastet till separata Linux-identiteter ligger kvar i Git för framtida bruk men är inte kopplade till Matrik DEV eller terminalflödet. Servern registrerar inga driftsättnings-API-rutter och skapar inget klientuttag. Ingen administratörsåtgärd krävs för det lokala terminalflödet.

Se också avsnittet [Produktion och säker kodåtergång](#produktion-och-säker-kodåtergång) för exakta spärrar, backup, migrering och rollback. En lyckad `prod:check` är en läskontroll; den är inte ett godkännande att publicera.

### Framtida kontrollerad produktionsdatakopia

Vid framtida behov kan ett separat arbete utreda export av ett begränsat och uttryckligen valt dataset från PROD, sanering av personuppgifter, kontrollerad import till `matrik_dev`, verifiering av att inga identifierare/hemligheter följer med och dokumenterad borttagning/uppdatering av DEV-kopian. En sådan kopia ska kräva separat uttryckligt godkännande och får inte omfatta OAuth-token, sessioner, lösenord eller återställningsmaterial. Detta är dokumenterat som framtida utvecklingsarbete; inget sådant export- eller importflöde är implementerat här.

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

Vanlig commit, push och Git-sammanslagning startar ingen driftsättning i detta repo. `prod:status` och `prod:check` är läsbara. Inför en uttryckligt beställd publicering kontrolleras server, aktiv process, arbetskatalog, produktionsrevision och remote på nytt. Kör först `npm run release:scope -- --from PROD_SHA` från den rena releasekopian och granska commit- och fillistan; isolera orelaterade ändringar på en releasegren. Kör alltid full `release:verify` efter sista committen. `prod:deploy` använder verifieringsunderlag från den rena, committade och pushade releasekopian. Ett separat kataloglås avvisar parallella körningar, och operatören bekräftar exakt revisionspar med `DRIFTSÄTT`. Kommandot verifierar releaseunderlaget, migreringar, backupskydd och diskutrymme. Normal risk använder befintlig code-only-väg och kräver aktuell journalrefererad lokal rollbackpunkt och färsk status från både Drive och Dropbox. Utökad eller osäker risk kräver en ny komplett backup och återställningsverifiering hos båda målen. Därefter stoppas tjänsten, koden byts, tjänsten startas och faktisk revision, processkatalog, webb, API och databas verifieras. Status- och driftsättningskontroller använder samma `processWorkingDirectory`-väg: först `/proc/<pid>/cwd`, sedan en begränsad `systemd --user`-kontroll vid `EACCES`; flödet misslyckas stängt om katalogen inte kan bekräftas. Fel efter start stoppar automatisk kodåtergång när den nya servern kan ha tagit emot skrivningar.

Vid utökad risk exporteras den kompletta punkten lokalt en gång. Därefter skickas den direkt med deployment-skydd till båda oberoende målen och respektive uppladdning, repositorykontroll, återläsning, filkontroll och isolerad databasåterställning verifieras. Den lokala punkten skyddas före extern överföring så att den finns kvar vid avbrott. Backupjournalen rapporterar exporttid och separata faser per mål utan leverantörernas diagnostikutdata. `backup:complete` och backupens båda återställningskontroller körs fortsatt; inga säkerhetskrav har tagits bort.

Vid normal kodrisk återanvänder deployflödet verifieringen och artefakten, skapar ingen ny full backup och kräver ändå den journalrefererade lokala rollbackpunkten samt färsk status för Drive och Dropbox. Vid utökad risk skapar det en ny komplett redaktionell backup och kräver att samma punkt verifieras hos båda målen före kodbyte. Tjänst, processkatalog, revision, webb, API och databas kontrolleras efter start. Om hälsokontrollen misslyckas efter att nya koden kan ha tagit emot skrivningar sker ingen automatisk kodrollback. Produktionsdata återställs aldrig automatiskt.

Nya migrationsfiler kräver `--migration-assessment /privat/bedomning.json` med exakt `from`, `to`, `files` (samma ordning som Git-diffen) och `backwardCompatible: true` efter separat teknisk granskning. Ändrade eller borttagna migrationer avvisas. Migreringen körs transaktionellt efter verifierad backup och före kodbyte. En misslyckad migrering stoppar bytet. Bedömningen är ett manuellt ansvar; kommandot kan inte bevisa semantisk bakåtkompatibilitet.

Om kommandot avbryts efter tjänststart men målrevisionen faktiskt körs, gör ingen automatisk rollback. Kontrollera tjänst, processkatalog, revision, webb, API, databas och backup. En saknad journalpost kan stämmas av först när exakt releaseartefakt och sparad rollbackbyggnad matchar, processen är frisk och målrevisionen är pushad. Vanlig avstämning verifierar en befintlig komplett backup. Om en migrering redan körts krävs exakt privat kompatibilitetsbedömning och bekräftelse av migreringsposten i `schema_migrations`; verktyget skapar då en aktuell komplett redaktionell backup och återställningsverifierar den hos båda målen före lokal `AVSTÄM`. Avstämningen kör aldrig om migreringen, lämnar affärsdata orörd och sparar migreringslistan i journalen, så att rollback till äldre kod fortsätter att blockeras.

Manuell rollback får endast riktas mot exakt `from`-revision i senaste journalposten. Den kräver kontroll av offlineköerna och hashverifiering av sparad byggnad; vid utökad risk skapas en ny komplett backup vars dataavtryck måste matcha backupen från före driftsättningen. En registrerad migrering stoppar rollback. `ROLLBACK` bekräftas lokalt innan kodbyte. Om kodbyte eller hälsokontroll misslyckas försöker verktyget återställa den kod som kördes före försöket; produktionsdata lämnas orörd.

En isolerad integrationstest kör verkliga filkopior och byter, startar om och hälsokontrollerar en Node-tjänsteprocess i en temporär katalog och port. Simulering (`--simulate SÖKVÄG`) accepterar endast en markerad katalog under systemets temporära katalog och använder en separat adapter utan riktig `systemctl`, Docker-produktionsdatabas, produktionsarbetskopia eller backupmål.
