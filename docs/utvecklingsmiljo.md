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
| `npm run prod:deploy -- --target SHA --confirm SHA` | En verklig åtgärd kräver dessutom en root-skyddad releaseattestering och ett giltigt engångsgodkännande från den separata driftauktoriteten. De finns inte installerade på den här datorn; kommandot blockeras. |
| `npm run prod:rollback -- --target SHA --confirm SHA --queues-clear` | Kräver uttrycklig beställning och en separat signerad behörighetsväg. Rollback är blockerad tills den behörigheten är särskilt utformad och installerad. |

`release:verify` är en utvecklingskontroll och kandidatbyggare, inte en separat betrodd produktionsverifierare. Dess JSON och artefakt ligger i en katalog som DEV äger och kan därför inte ligga till grund för ett operatörsgodkännande. En framtida, separat verifieraridentitet måste hämta exakt pushad revision i en privat arbetskopia, köra Linux/PostgreSQL-sviten och backupverktygstester utan produktionshemligheter, bygga artefakten och signera revision, testresultat, källträdshash och artefakthash med Ed25519. Deployidentiteten verifierar signaturen och hashar artefakten igen före godkännande och före installation. Inloggningsuppgifter för de två syntetiska kontona finns endast i `~/.matrik-development/test-accounts.json` med privata filrättigheter. Skriv inte in dem i rapporter eller Git. Mailpit finns på `http://127.0.0.1:8026/`; meddelanden skickas bara till lokal SMTP på port 1026. Google-inloggning och redaktionell Google-åtkomst är inte simulerade; testa dem separat med riktiga testuppgifter vid behov.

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
4. `npm run release:verify -- --target FULL_SHA` är en lokal kontroll och kandidatbyggare. Den kör full Linux/PostgreSQL-testsvit, backupverktygstester och produktionsbygget, men dess resultat är skrivbart av DEV och kan inte auktorisera produktion. En separat verifieraridentitet måste upprepa dessa kontroller, skriva en Ed25519-attestering och skydda artefakten.
5. DEV-knappen skapar endast en kortlivad begäran i en separat driftauktoritet. Oscar granskar hel Git-SHA, verifierad artefakthash och testresultat på den fristående driftportalen och godkänner med sin engångskod. Först därefter får den fasta deployvägen läsa attesterad artefakt, kontrollera aktuell produktion, göra nödvändiga säkerhetskopior, installera och köra hälsokontroller. Nya migreringar kräver en separat exakt kompatibilitetsbedömning.

## Separat driftbehörighet (#78)

Koden innehåller en Ed25519-baserad attestering för release, signerad engångsauktorisering, TOTP-kontroll med replay-skydd, fristående godkännandesida och ett DEV-uttag med endast `status` och `propose`. UDS tillåter inte `approve`, `start` eller godtyckliga kommandon. Den gamla runnerns `start` svarar 503 och filen `deployment-authorization.json` i DEV har ingen behörighetsverkan. `prod:deploy` avvisar exakt `--confirm` plus `MATRIK_PRODUCTION_ACTION` om root-skyddad nyckel och färskt signerat engångsgodkännande saknas. Innan installation hämtas verifieringsattestering och artefakt från `/var/lib/matrik-deployer/releases/<SHA>/`; deras innehåll hashkontrolleras igen.

Den faktiska serviceinstallationen är ännu inte gjord. `matrik-dev.service` och produktionens `matrik.service` kör fortfarande som Oscar UID 1000. Den rootinstallerade service-startaren, verifierarens säkra testmiljö och signerade releaseleverans är inte konfigurerade. Därför är knappen blockerad i den riktiga DEV-instansen och verklig `prod:deploy`, rollback och avstämning kan inte startas. Den lokala verifieringskatalogen är inte en betrodd källa. En simulerad passering i testerna bevisar krypto- och flödeslogik men inte Linux-UID-isolering.

Det finns också en avsiktlig installationsspärr i den kvarvarande produktionsadaptern: `scripts/production-action.js` gör själv fasta Git-, `systemctl`, `npm`- och filsystemsoperationer i produktionsarbetskatalogen. Den får inte köras som deployeridentiteten eller ges direkt skrivbehörighet till produktionskod. Innan skarp aktivering måste den ersättas med en separat, root-skyddad installationskomponent som endast tar emot ett verifierat release-id, kontrollerar engångsgodkännandet och signaturerna igen, installerar artefakten i en förutbestämd versionskatalog och växlar den aktiva versionen via en enda fast operation. Den ska inte acceptera skaltext, programnamn, filsystemmål eller tjänstenamn från DEV. Den här installationskomponenten och dess riktiga Linux-negativtester ingår inte i denna ändring.

### Avgränsade administratörsåtgärder före eventuell installation

Oscar behöver administratörsåtkomst för att sätta Linux-identitetsgränsen. Gör detta som en planerad serviceunderhållsåtgärd; starta eller aktivera inte någon deployer- eller verifierartjänst i detta steg.

1. Skapa separata systemkonton utan interaktiv inloggning: `matrik-dev`, `matrik-verify`, `matrik-deploy` och `matrik-prod`. Skapa gruppen `matrik-dev-submit` och lägg endast `matrik-dev` i den. Lägg inget av kontona i `sudo` eller `docker`.
2. Flytta DEV:s beständiga katalog från `/home/oscar/.matrik-development` till en privat katalog som `matrik-dev` äger; kopiera och kontrollera den innan en senare underhållsändring av DEV-tjänsten. Behåll originalkopian tills katalog, syntetiska konton, PostgreSQL, Mailpit och PWA har verifierats under det nya kontot.
3. Migrera `matrik.service` från Oscars systemd-användartjänst till en systemtjänst som kör `matrik-prod`. Behåll produktionskatalog, databas, miljöfil och port oförändrade under själva förberedelsen. Ge produktionsprocessen endast dess nuvarande runtime-hemligheter. De får inte läsas av `matrik-dev`.
4. Installera verifierar- och deployerkod rootägda och skrivskyddade under `/opt/matrik-deployer`; lägg konfiguration under `/etc/matrik-deployer`. Nycklar ska separeras: release-privatnyckel endast `matrik-verify` (0600), release-publiknyckel rootägd (0644), godkännande-privatnyckel och TOTP-hemlighet endast `matrik-deploy` (0600), godkännande-publiknyckel rootägd (0644). Lägg verifierade versioner i `/var/lib/matrik-deployer/releases/` med verifierarägda skrivskyddade filer och kataloger; lägg engångsstatus i deployerns privata statekatalog.
5. Kör deployer och verifierare med `NoNewPrivileges=yes`, tom `CapabilityBoundingSet`, `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes`, `ProtectKernelTunables=yes`, `ProtectControlGroups=yes` och utan godtycklig sudo- eller Dockeråtkomst. Begärsuttaget ska vara `/run/matrik-deployer/request.sock`, läsbart/skrivbart endast av `matrik-deploy` och gruppen `matrik-dev-submit`; portalens HTTP-bindning ska endast vara `127.0.0.1:4175` med strikt Origin-kontroll och utan CORS.
6. Ge inte `matrik-deploy` Polkit-, sudo-, Git-, npm-, Docker- eller produktionskatalogrättigheter. Implementera först den saknade root-skyddade fasta installationskomponenten. Den ska verifiera signed release och operatörsauktorisering igen, installera endast till en versionskatalog som anges av verifierat release-id och växla en fast aktiv pekare/tjänst. Ingen parameter från DEV får bli ett kommando eller godtycklig sökväg. Tjänstfiler och produktionshemligheter förblir root-/`matrik-prod`-skyddade.
7. Före aktivering krävs verifierarens isolerade testdatabas och signerade releaseleverans, installationskomponenten ovan samt filvis kontroll av varje service- och nyckelrättighet. Kör därefter negativa tester som `matrik-dev` med `runuser`: läs release-/operatörsnycklar eller produktionshemligheter, ändra deployerkod/attestering/artefakt, skapa godkännande och skicka `exec`, `start` eller `approve` över DEV-uttaget. Försök även skriva produktionskod och rikta installationskomponenten mot alternativa sökvägar. Samtliga ska nekas. Spara resultaten innan tjänster eventuellt aktiveras.

De exakta konto- och serviceändringarna ovan har inte körts. Använd inte `systemctl enable` eller `start` för en skarp deployer eller verifierare innan separat godkännande och den saknade verifierar-/installationsdelen är färdig.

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

Vanlig commit, push och Git-sammanslagning startar ingen driftsättning. `prod:status` och `prod:check` är läsbara, men ändrar inte produktion. `release:verify` kör lokala tester och bygger en kandidat; filerna kan ändras av DEV och räknas inte som betrodd attestering. En installerad verifieraridentitet måste signera testresultat, exakt revision, källträdshash och artefakthash. Deployern kontrollerar signerad attestering, artifact-kompatibilitet, aktuell produktion, migrationer, diskutrymme, backupskydd och lås. Oscar måste godkänna samma SHA och artefakthash i den fristående portalen med en oanvänd TOTP-kod. Den verkliga installationen är inte konfigurerad på den här datorn; alla riktiga produktionsåtgärder är därför blockerade.

Riskklassningen använder både filvägar och tillagt kodinnehåll. Databas-, server-, säkerhets-, backup-, beroende-, konfigurations- och okända produktionspåverkande ändringar går till utökat läge. Normala ändringar kräver aktuella lokala och båda externa backupmålen samt en kopia av föregående `dist` för kodåtergång. De kör varken full testsuite, nytt bygge, redaktionell export eller full extern återställning. Utökade ändringar kräver befintlig komplett redaktionell backup och verifiering innan bytet; om backupkonfigurationen kräver extern överföring måste den också lyckas. Nya migreringar kräver en exakt separat bedömning. Ingen databas rollback görs automatiskt.

När en framtida, separat godkänd systeminstallation finns på plats startas produktionstjänsten och faktisk revision, processkatalog, webb, API och databas kontrolleras. Hälsokontrollen väntar upp till 30 sekunder. Ett normalt kodbyte utan migrering får automatisk kodrollback vid misslyckad hälsokontroll; utökade ändringar kräver manuell felsökning eller kontrollerad separat rollback. Per-steg tider och status skrivs till privata jobbfiler och åtgärdsjournalen. Den nuvarande branch-innehåller inte en aktiverad root-service för detta flöde.

Nya migrationsfiler kräver `--migration-assessment /privat/bedomning.json` med exakt `from`, `to`, `files` (samma ordning som Git-diffen) och `backwardCompatible: true` efter separat teknisk granskning. Ändrade eller borttagna migrationer avvisas. Den nya migrationen körs transaktionellt med produktionsägarens separata miljöfil efter verifierad backup och före kodbyte. En misslyckad migration stoppar bytet. Bedömningen är ett manuellt ansvar; kommandot kan inte bevisa semantisk bakåtkompatibilitet.

Efter att den framtida driftauktoriteten har installerats och en uttrycklig beställning finns ska ett avbrott **efter** tjänststart hanteras genom kontroll av tjänst, processkatalog, revision, webb, API, databas och backup. `prod:reconcile` är för närvarande blockerad och får inte användas för att skriva en journalpost.

`prod:rollback` är blockerad tills separat signerad behörighetsväg för rollback har granskats. När den finns ska den endast gälla senast registrerade driftsättning, med faktisk kontroll av offlineköer, ny komplett backup och jämförelse av produktionens tabellavtryck och externa backupfiler. Simuleringsläget (`--simulate SÖKVÄG`) accepterar endast en markerad katalog under systemets temporära katalog, avvisar symboliska länkar för statusfilerna och använder en helt separat adapter utan `systemctl`, Docker, produktionsbackup eller produktionsarbetskopia.
