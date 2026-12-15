# Beständig utvecklingsmiljö

## Backupövergång #74

Backupmål, återställningsordning och historik finns i
[`backupinfrastruktur.md`](backupinfrastruktur.md). Produktionsflödet behåller
den journalrefererade lokala rollbackpunkten. Vid utökad risk skapar
`prod:deploy` dessutom en ny komplett redaktionell backup och kräver att samma
punkt verifieras hos både Google Drive och Dropbox. Kör aldrig
`retention-apply` som test mot det verkliga repositoryt.

## Historisk miljönotering (12 december 2026)

Utvecklingskopian `/home/oscar/projects/matrik` på branchen `codex/matrik-backup-infrastructure` är skild från tjänstens produktionskatalog `/home/oscar/projects/matrik-production`. Den aktiva användartjänsten `matrik.service` kör produktionens revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139` från produktionskatalogen. DEV kör en annan användartjänst, `matrik-dev.service`, och en separat databas. Båda tjänsterna är aktiva och aktiverade för start vid datorstart; användarens systemd-linger är på. Produktionsdatabasen använder loopback-port 55433. DEV använder PostgreSQL-port 55434 och en privat datakatalog under `~/.matrik-development`. DEV-starten läser inte arbetskopians `.env` eller produktionens miljöfil. Tjänsterna kör under samma Linux-konto, men DEV-tjänstens systemd-mount-namespace gör produktionskatalogen otillgänglig för DEV-processerna. DEV:s applikationsroll har bara behörighet i `matrik_dev`.

Windowsmiljön som beskrivits tidigare, med 76 recept och testkonton under `.local/install-image-test/production-copy/`, fanns inte på den här Linuxarbetskopian. På Lenovard importerades **enbart den publicerade katalogen** från produktionskatalogens `.local/published/`. Inga produktionskonton, hushåll, sessioner eller OAuth-uppgifter kopierades.

## Kommandon

Kräver Node.js 22 eller senare och Docker Compose. Kör från en utvecklingsarbetskopia:

| Kommando | Verkan |
| --- | --- |
| `npm run dev:setup` | Installerar npm-beroenden vid behov, startar separat PostgreSQL 17 och Mailpit, migrerar den lokala databasen och skapar två beständiga syntetiska konton och hushåll. Kan köras om. |
| `npm run dev:start` | På den kanoniska branchen och med standardprofil startar Linux `matrik-dev.service` i dess avgränsade systemd-mount-namespace. I ett annat worktree startar en separat lokal instans när `MATRIK_DEV_HOME` pekar på en skapad profil. Starten bevarar data. |
| `npm run dev:service:install` | Installerar standardtjänsten endast från en ren `codex/matrik-development`-arbetskopia. Verifierar PROD-tjänstens verkliga systemd- och processkatalog och använder den i `InaccessiblePaths`. Starta tjänsten separat efter installation. |
| `npm run dev:profile:create -- --name SLUG` | Skapar en privat profil med slumpmässiga utvecklingshemligheter och fem lediga portar för ett isolerat worktree. Skriv inte ut eller kopiera profilens `config.json`. |
| `npm run dev:check-parity` | Verifierar att aktiv PROD och dess senaste journalförda revision finns i lokal och pushad kanonisk DEV samt att standard-DEV kör rätt arbetskopia. |
| `npm run dev:integrate-production [-- --push]` | Integrerar exakt den aktiva, journalförda PROD-revisionen i `codex/matrik-development`. Vid en ny merge körs full Node-testsvit, backuptester och bygge. `--push` pushar den kanoniska grenen, aldrig PROD. |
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
| `npm run prod:reconcile -- --target FULL_SHA --from FULL_SHA [--backup-dir PATH]` | Journalför en redan aktiv och frisk release efter hashkontroll och lokal `AVSTÄM`. Med redan körda migreringar krävs exakt privat migreringsbedömning och en ny komplett backup som återställningsverifieras hos båda leverantörerna. |

`npm run build` är den separata produktionsbyggkontrollen. Inloggningsuppgifter för de två syntetiska kontona finns endast i standardprofilens `~/.matrik-development/test-accounts.json` med privata filrättigheter. Skriv inte in dem i rapporter eller Git. Mailpit finns på standardprofilens `http://127.0.0.1:8026/`; profiler skriver ut sina egna portar. Google-inloggning och redaktionell Google-åtkomst är inte simulerade; testa dem separat med riktiga testuppgifter vid behov.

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

Utvecklingsstarten använder en slumpmässig separat databashemlighet och applikationsroll, privat filkatalog, syntetiska testkonton och lokal Mailpit. Den rensar `MATRIK_*`- och Google-variabler ur den ärvda processen och sätter DEV-anslutningen uttryckligen. Systemd hämtar PROD:s verkliga arbetskatalog och döljer den för standard-DEV med `InaccessiblePaths`. `dev:status` visar aktuell katalog, revision, databasadress och portar utan lösenord. Ändra inte dessa spärrar för att testa mot produktionsdata.

## Normalt utvecklings- och publiceringsflöde

1. Utgå från `codex/matrik-development`. Skapa en separat `codex/<uppgift>`-gren och Git-worktree för varje avgränsad uppgift. Kontrollera branch, PROD-revision och origin först; bevara ocommittade ändringar.
2. Standard-DEV och `~/.matrik-development` tillhör endast den kanoniska arbetskopian. För varje parallellt worktree, skapa en privat profil med `npm run dev:profile:create -- --name SLUG` och starta via `MATRIK_DEV_HOME="$HOME/.matrik-development-worktrees/SLUG" npm run dev:start`. Använd inte standardprofilens portar, databas eller filer i ett annat worktree.
3. Granska ändringen och kör relevanta tester. När standard-DEV är igång laddas frontend om direkt; serverfiler startar om DEV-API:t. Vid behov kontrollera `npm run dev:status` och `journalctl --user -u matrik-dev.service -f`.
4. Granska och integrera färdiga uppgifter i den kanoniska branchen. Git push startar ingen publicering.
5. Publicering sker endast efter en uttrycklig separat beställning. `prod:deploy` kräver att origininnehållet i kanonisk DEV redan innehåller aktuell PROD-revision och blockerar tidigt om pariteten saknas. Övriga befintliga säkerhetskrav, releaseverifiering, backupgrindar och operatörsbekräftelse kvarstår.
6. Efter varje lyckad PROD-release körs `npm run dev:integrate-production` från kanonisk arbetskopia. Verktyget kontrollerar tjänst och journal, integrerar den faktiskt driftsatta revisionen, testar en ny merge och kan pusha kanonisk DEV med `-- --push`. Kör därefter `npm run dev:check-parity`. Det skapar inte en produktionsrelease.

Se också avsnittet [Produktion och säker kodåtergång](#produktion-och-säker-kodåtergång) för exakta spärrar, backup, migrering och rollback. En lyckad `prod:check` är en läskontroll; den är inte ett godkännande att publicera.

### Riskklassning av releaseinnehåll

Risk bedöms på både filväg och faktisk diff. Tydligt avgränsade CSS-/bildändringar, bokstavliga UI-översättningar och vanliga lokala formulär- eller vyinteraktioner kan få normal risk. En ändring i en autentiseringsrelaterad fil klassas efter sitt innehåll; filnamnet eller en `onChange`-händelse är inte ensam tillräcklig för utökad risk. Den aktuella inloggningsreleasen, inklusive det granskade valet att minnas e-post eller Google lokalt, ligger som regressionstest och klassas som normal risk.

Databas- och serverkod, migreringar, backup-/releaseinfrastruktur, autentiseringsanrop, behörigheter, API-/nätverksändringar, token eller annan beständig känslig lagring samt otydliga eller blandade ändringar förblir utökad risk. Saknad diff, okänd filväg eller okänd UI-effekt faller också tillbaka till utökad risk. Riskklassningen har ingen manuell etikett som kan sänka risknivån. Alla releaser kör fortsatt full testsvit, backuptester och bygge.

### Framtida kontrollerad produktionsdatakopia

Vid framtida behov kan ett separat arbete utreda export av ett begränsat och uttryckligen valt dataset från PROD, sanering av personuppgifter, kontrollerad import till `matrik_dev`, verifiering av att inga identifierare/hemligheter följer med och dokumenterad borttagning/uppdatering av DEV-kopian. En sådan kopia ska kräva separat uttryckligt godkännande och får inte omfatta OAuth-token, sessioner, lösenord eller återställningsmaterial. Detta är dokumenterat som framtida utvecklingsarbete; inget sådant export- eller importflöde är implementerat här.

## Isolering och flera worktrees

Standardkatalogen `~/.matrik-development` och Compose-volymen `matrik-development_development-db` tillhör endast den kanoniska branchen. `npm run dev:profile:create -- --name SLUG` skapar en privat katalog under `~/.matrik-development-worktrees/SLUG`, genererar separata slumpmässiga uppgifter och letar efter fem lediga portar. I uppgiftens worktree körs `MATRIK_DEV_HOME="$HOME/.matrik-development-worktrees/SLUG" npm run dev:start`. Varje profil får en egen Compose-volym och egna konton/katalogfiler. Profilkonfigurationen innehåller autentiseringshemligheter och ska aldrig kopieras, committas eller skrivas ut. Kör start, status och stopp från samma worktree med samma profil.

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

Vanlig commit, push och Git-sammanslagning startar ingen driftsättning i detta repo. `prod:status` och `prod:check` är läsbara. Inför en uttryckligt beställd publicering kontrolleras server, aktiv process, arbetskatalog, produktionsrevision och remote på nytt. Kör först `npm run release:scope -- --from PROD_SHA` från den rena releasekopian och granska commit- och fillistan. Om den innehåller orelaterat arbete skapas en releasegren från aktuell produktion med endast avsedda ändringar. Kör därefter alltid full `release:verify` efter sista committen. `prod:deploy` använder den rena, committade och pushade releasekopians verifieringsunderlag; ett separat kataloglås avvisar parallella körningar och operatören bekräftar exakt revisionspar med `DRIFTSÄTT`. Kommandot verifierar releaseunderlaget, migreringar, backupskydd och diskutrymme. Normal risk använder befintlig code-only-väg och kräver fortfarande aktuell journalrefererad lokal rollbackpunkt och färsk status från både Drive och Dropbox. Utökad eller osäker risk kräver en ny komplett backup och återställningsverifiering hos båda målen. Därefter stoppas tjänsten, koden byts, tjänsten startas och faktisk revision, processkatalog, webb, API och databas verifieras. Status- och driftsättningskontroller använder samma begränsade reservväg via `systemd --user` om åtkomst till `/proc/<pid>/cwd` nekas; kontrollen misslyckas stängt om katalogen inte kan bekräftas. Fel efter start stoppar automatisk kodåtergång när den nya servern kan ha tagit emot skrivningar.

Vid utökad risk exporteras den kompletta punkten lokalt en gång. Därefter skickas den direkt med deployment-skydd till båda oberoende målen och respektive uppladdning, repositorykontroll, återläsning, filkontroll och isolerad databasåterställning verifieras. Den lokala punkten skyddas före extern överföring så att den finns kvar vid avbrott. Backupjournalen rapporterar exporttid och separata faser per mål utan leverantörernas diagnostikutdata. `backup:complete` och backupens båda återställningskontroller körs fortsatt; inga säkerhetskrav har tagits bort.

Nya migrationsfiler kräver `--migration-assessment /privat/bedomning.json` med exakt `from`, `to`, `files` (samma ordning som Git-diffen) och `backwardCompatible: true` efter separat teknisk granskning. Ändrade eller borttagna migrationer avvisas. Migreringen körs transaktionellt med produktionsägarens separata miljöfil efter verifierad backup och före kodbyte. En misslyckad migration stoppar bytet. Bedömningen är ett manuellt ansvar; kommandot kan inte bevisa semantisk bakåtkompatibilitet.

Om kommandot avbryts **efter** tjänststart men målrevisionen faktiskt körs, gör ingen automatisk rollback. Kontrollera tjänst, processkatalog, revision, webb, API, databas och backup. En saknad åtgärdsjournal kan stämmas av först när exakt releaseartefakt och sparad rollbackbyggnad matchar, processen är frisk och målrevisionen är pushad. Vanlig avstämning verifierar en befintlig komplett backup. Om en migrering redan körts krävs dessutom exakt privat kompatibilitetsbedömning och att migreringen finns i `schema_migrations`; verktyget skapar då en aktuell komplett redaktionell backup och verifierar den hos båda målen innan lokal `AVSTÄM`. Avstämningen kör aldrig om migreringen och återställer aldrig produktionsdata. Den bevarar migreringslistan i journalen, vilket fortsätter att blockera en osäker rollback till äldre kod.

`prod:rollback` är bara för den senast registrerade driftsättningen. Den kräver samma exakta markörer, `--queues-clear` efter faktisk kontroll av frånkopplade enheter och en ny komplett backup. Databasens 15 tabellavtryck, lokalt arkiverade filer och externa backupfiler jämförs mot backupen före bytet. En skillnad eller migration stoppar automatisk kodåtergång; ingen äldre databas återställs automatiskt. Vid lika data återinstalleras tidigare kod och driftkontrollerna upprepas. Backupmappen och åtgärdsloggen är privata. Simuleringsläget (`--simulate SÖKVÄG`) accepterar endast en markerad katalog under systemets temporära katalog, avvisar symboliska länkar för statusfilerna och använder en helt separat adapter utan `systemctl`, Docker, produktionsbackup eller produktionsarbetskopia.
