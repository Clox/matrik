# Beständig utvecklingsmiljö

## Backupövergång #74

Den externa Restic-piloten och återställningsordningen finns i
[`backupinfrastruktur.md`](backupinfrastruktur.md). Den nya koden för låst
lokal backup och filbaserad extern backup finns endast i utvecklingsgrenen
tills ett separat produktionsbeslut fattas. Ingen förändring i #78 har startat
produktion, ändrat backupdata eller använt en simuleringsflagga mot en verklig
arbetskopia.

## Läget på Lenovard den 12 december 2026

Utvecklingskopian `/home/oscar/projects/matrik` på branchen `codex/matrik-shopping-hierarchy` är skild från tjänstens produktionskatalog `/home/oscar/projects/matrik-production`. Den aktiva användartjänsten `matrik.service` kör produktionens revision `fb306f5ed5c16dfd59a776909ce0c334895100e9` från produktionskatalogen. DEV kör `matrik-dev.service` och en separat databas. Båda tjänsterna kör fortfarande under Oscars UID 1000; DEV:s mount-namespace döljer produktionskatalogen men är inte en Linux-identitetsgräns. Produktionsdatabasen använder loopback-port 55433. DEV använder PostgreSQL-port 55434 och en privat datakatalog under `~/.matrik-development`. DEV-starten läser inte arbetskopians `.env` eller produktionens miljöfil. DEV:s applikationsroll har bara behörighet i `matrik_dev`.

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
| `npm run release:verify -- --target SHA` | Kör lokal full Linux/PostgreSQL-svit, backupverktygstester och produktionsbygge för ren HEAD och sparar ett privat kandidatunderlag/artefakt. Det är inte en betrodd eller signerad produktionsattestering. |
| `npm run prod:runner` | Legacy-runnern får endast status och läsning; dess startfunktion svarar fail-closed. Starta den inte som produktionsdrift. |
| `npm run prod:deploy` | Begär driftsättning av aktuell ren, committad HEAD via `/run/matrik-deployer/request.sock`. Ingen SHA behöver skrivas. Kommandot kan bara skapa en begäran; det kan inte godkänna eller installera. Driftauktoriteten är ännu inte installerad på den här datorn, så begäran blockeras. |
| `npm run prod:rollback -- --target SHA --confirm SHA --queues-clear` | Kräver uttrycklig beställning och en separat signerad behörighetsväg. Rollback är blockerad tills den behörigheten är särskilt utformad och installerad. |

`release:verify` är en lokal kontroll och kandidatbyggare, inte en separat betrodd produktionsverifierare. Dess JSON och artefakt ligger i en katalog som DEV äger och kan därför inte ligga till grund för ett operatörsgodkännande. En betrodd verifieraridentitet måste själv hämta exakt revision, köra tester och bygge utan produktionshemligheter och signera resultatet med en privat Ed25519-nyckel som DEV inte kan läsa. Den verifierade artefakten måste publiceras i den root-skyddade releaskatalogen. Den separata verifierartjänsten och dess leveranskoppling är ännu inte installerade. Inloggningsuppgifter för de två syntetiska kontona finns endast i `~/.matrik-development/test-accounts.json` med privata filrättigheter. Skriv inte in dem i rapporter eller Git. Mailpit finns på `http://127.0.0.1:8026/`; meddelanden skickas bara till lokal SMTP på port 1026. Google-inloggning och redaktionell Google-åtkomst är inte simulerade; testa dem separat med riktiga testuppgifter vid behov.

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

DEV lägger en fast orange **DEV · Utvecklingsmiljö · testdata**-rad ovanför appen och en länk tillbaka till PROD. Fliknamn, favicon, installationsnamn och separat ikon visar också DEV. PWA-manifestet heter **Matrik DEV**, använder sin befintliga manifestidentitet `/` på DEV-origin och självassocierar installationskontrollen med DEV-manifestets separata URL. Den skilda DEV-originen gör installationen separat från PROD utan att byta identitet för en redan installerad DEV-app. DEV registrerar sin service worker på en separat skript-URL och använder egna cache-prefix, IndexedDB-databasen `matrik-dev-offline-v1` och DEV-origin. PROD behåller `Matrik`, ordinarie favicon/manifest, cache-prefix och IndexedDB-namn. Webbläsarens origin-isolering håller även service worker, Cache Storage, localStorage och installerad PWA skilda mellan `matrik.se` och Tailscale-värdnamnet. DEV/API-länken i PROD visas bara för systemadministratörer i den nya produktionskoden; den blir synlig först efter en separat uttryckligen godkänd publicering. Vanliga PROD-användare ser den inte. Länkarna navigerar mellan två origins och växlar aldrig API eller databas inne i samma instans.

Utvecklingsstarten använder en slumpmässig separat databashemlighet och applikationsroll, privat filkatalog, syntetiska testkonton och lokal Mailpit. Den rensar `MATRIK_*`- och Google-variabler ur den ärvda processen och sätter DEV-anslutningen uttryckligen. På den här Linuxdatorn döljer systemd dessutom hela `/home/oscar/projects/matrik-production` för DEV-tjänsten med `InaccessiblePaths`; `npm run dev:start` använder tjänsten när den är installerad. PostgreSQL/Compose publicerar bara DEV-port 55434 på loopback. `dev:status` visar aktuell katalog, revision, databasadress och portar utan lösenord. Ändra inte dessa spärrar för att testa mot produktionsdata.

## Normalt utvecklings- och publiceringsflöde

1. Be Codex ändra funktionen i den överenskomna utvecklingsbranchen. Kontrollera branch, produktionsrevision och remote innan implementation; befintliga utvecklingsdata och ocommittade ändringar bevaras.
2. Codex kör relevanta funktionella tester och granskar visuella ändringar i DEV. Kontrollera vid behov `npm run dev:status` och `journalctl --user -u matrik-dev.service -f`.
3. Granska och godkänn färdig ändring separat. Därefter kan grenen pushas enligt uppdraget; commit och push startar aldrig publicering.
4. `npm run release:verify -- --target FULL_SHA` kör lokal full Linux/PostgreSQL-testsvit, backupverktygstester och produktionsbygge. Utdata ägs av DEV och får inte signeras eller användas som betrodd produktionsverifiering.
5. Terminalkommandot `npm run prod:deploy` och DEV-knappen begär aktuell ren HEAD. Den separata driftportalen ska visa exakt revision, produktionsrevision och artefaktkontrollsumma; Oscar godkänner där med sin engångskod. Driftauktoritetens tjänst och verifierarens signerade leverans saknas fortfarande, så ingen sådan begäran kan ännu godkännas eller installeras.

## Separat driftbehörighet (#78)

Den fasta installationskomponenten finns nu i `scripts/deployment-installer.js`, med en argumentlös wrapper i `ops/deployment/matrik-install`. Den verifierar Ed25519-attestering och Oscars engångsgodkännande, binder dem till exakt måltrevisions-SHA, produktionsbas, källträd och byggartefakt, kopierar och hashar paketet igen, avvisar länkar/specialfiler, gör en atomär versionsväxling och återställer föregående kod om omstart eller HTTP-hälsokontroll misslyckas. `sudoers`-regeln tillåter endast den fasta wrappern utan argument. Installerad kod, nycklar, release- och produktionstjänst måste ha separata ägare; komponenten är inte installerad eller aktiverad.

En isolerad Linux-körning testar riktiga filkopior, säker extrahering, versionssymlink, omstart av en Node-tjänsteprocess, HTTP-kontroller och återställning efter fel. En rootful, tillfällig Dockerkörning verifierar dessutom faktiska åtkomstnekanden mellan UID:n `matrik-dev`, `matrik-verify`, `matrik-deploy` och `matrik-prod`. `systemctl` är i testet ersatt av en snäv adapter som stoppar och startar den verkliga testprocessen; ingen systemd- eller produktionsenhet startades.

Den verkliga kedjan är fortfarande blockerad på den här datorn: DEV och aktiv PROD kör som Oscar UID 1000, de fyra separata Linux-kontona saknas, signerande verifierartjänst och driftauktoritetens start-/konfigurationskoppling saknas, och `/var/lib/matrik-deployer/releases/` innehåller inget betrott releasepaket. Därför misslyckas både knappen och `npm run prod:deploy` säkert mot det frånvarande driftuttaget. Den lokala `release:verify`-artefakten kan inte användas som ersättning.

### Administratörsåtgärder och återstående kodkoppling

Kör inga konto-, systemd- eller `sudoers`-ändringar ännu. Root-hjälparen är redo för installation och isolerad testning, men helpern ensam skapar inte en fungerande tjänst: före någon sådan ändring måste driftauktoritetens systemtjänst samt verifierarens signerade releaseleverans kopplas in och granskas. DEV-identiteten ska senare läggas endast i `matrik-dev-submit`; ingen DEV-/verifierar-/deployer-identitet får ingå i `sudo` eller `docker`. Produktionsprocessen ska köras som `matrik-prod` med `/etc/matrik/prod.env` och `/var/lib/matrik/.local`. Aktivering eller migrering av den befintliga produktionstjänsten kräver ett separat godkännande. När de två kvarvarande tjänstekopplingarna finns ska Oscar få exakta, filvisa `install`/`chown`/`chmod`-kommandon och en kontrollerad ordning för att skapa identiteter och installera dem utan att starta skarp drift.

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

Vanlig commit, push och Git-sammanslagning startar ingen driftsättning. `prod:status` och `prod:check` är läsbara, men ändrar inte produktion. `release:verify` producerar en lokal kandidat; DEV kan ändra den och den räknas inte som betrodd attestering. Den nya fasta installationshjälparen verifierar skyddad signatur och operatörsgodkännande igen och gör en atomär kodväxling med automatisk kodåtergång vid misslyckad hälsa. Driftauktoritet, signerad verifierarleverans och Linux-identiteter måste installeras innan den kan användas.

Legacy-flödet i `production-flow.js` innehåller risk- och backupkontroller men är avsiktligt frånkopplat från den nya root-hjälparen. Den nya hjälparen utför inga databasmigreringar eller backupoperationer och dess auktoritets-/verifierargrind måste kompletteras med en exakt kontroll av diff, migrationsfiler och tillämpligt backupkrav innan den kan godkänna en release. Förändringar som kräver migrering eller utökad backup är därför inte en färdig användningsväg i #78; ingen verklig release får godkännas tills grinden är inkopplad.

Den isolerade installationskontrollen mäter filkopiering, hashning, extrahering, verklig testprocessomstart och HTTP-hälsa. Dessa mätvärden beskriver endast testpaketet och är inte en prognos för verklig Matrik-driftsättning. Ingen faktisk produktionshastighet är ännu uppmätt.

Nya migrationsfiler kräver `--migration-assessment /privat/bedomning.json` med exakt `from`, `to`, `files` (samma ordning som Git-diffen) och `backwardCompatible: true` efter separat teknisk granskning. Ändrade eller borttagna migrationer avvisas. Den nya migrationen körs transaktionellt med produktionsägarens separata miljöfil efter verifierad backup och före kodbyte. En misslyckad migration stoppar bytet. Bedömningen är ett manuellt ansvar; kommandot kan inte bevisa semantisk bakåtkompatibilitet.

Efter att den framtida driftauktoriteten har installerats och en uttrycklig beställning finns ska ett avbrott **efter** tjänststart hanteras genom kontroll av tjänst, processkatalog, revision, webb, API, databas och backup. `prod:reconcile` är för närvarande blockerad och får inte användas för att skriva en journalpost.

`prod:rollback` är blockerad tills separat signerad behörighetsväg för rollback har granskats. När den finns ska den endast gälla senast registrerade driftsättning, med faktisk kontroll av offlineköer, ny komplett backup och jämförelse av produktionens tabellavtryck och externa backupfiler. Simuleringsläget (`--simulate SÖKVÄG`) accepterar endast en markerad katalog under systemets temporära katalog, avvisar symboliska länkar för statusfilerna och använder en helt separat adapter utan `systemctl`, Docker, produktionsbackup eller produktionsarbetskopia.
