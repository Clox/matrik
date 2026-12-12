# Säker utveckling av Matrik

## Backupmigrering #74

Den externa Matrik-lagringen och historisk migrering beskrivs i
`docs/backupinfrastruktur.md`. Google Drive-historiken är kopierad till ett
separat krypterat Dropbox-repository; ID-par och verifiering finns i
`docs/granskning-74-dropbox-2026-12-10/`. Migrerade historiska Restic-punkter är märkta
`historical` och skyddas tills en särskild gallringsplan har granskats. Kör
aldrig `retention-apply` som test mot det verkliga repositoryt. Den aktiva
produktionsbackupen och den journalrefererade lokala rollbackpunkten får inte
ändras eller raderas genom utvecklingskommandon. De privata Restic- och
rclone-uppgifterna finns utanför Git; återställningskitet måste även finnas i
Bitwarden. Lokala raderingskandidater kräver separat uttryckligt godkännande
för varje granskad lista.

## Automatisk backup för uppgift #74

Läs `docs/backupinfrastruktur.md` före arbete med extern backup eller
gallring. Matrik har separata krypterade Restic-repositoryn i Google Drive och
Dropbox och ett privat återställningskit i Bitwarden. Den godkända automatiska
vägen använder befintliga dagliga och veckovisa timrar, gemensam lokal export,
oberoende externa mål och separata kontroll- och retentionstimrar.
`retention-apply` och lokal radering får inte köras som test mot verkliga
backupper. Automatisk lokal gallring får endast beröra punkter efter den
privata aktiveringsstämpeln och med verifierade kopior hos båda leverantörerna.
De 27 uttryckligt godkända lokala kandidaterna raderades 2026-12-10;
granskningsunderlaget finns i `docs/granskning-74-slutlig-rensning-2026-12-10/`.
Övriga äldre lokala punkter har inget raderingsgodkännande.
Två äldre arbetskopior (`matrik-households-d` och `matrik-i18n-pwa`) avvecklades
separat 2026-12-11 efter filvis återställningsprov från båda leverantörerna.
Deras tre D-backupper, privata kataloger och D-testdatabasdump har egna
`historical`-snapshot; ID-par och återställningsresultat finns i
`docs/granskning-74-arbetskopior-2026-12-11/`. Git-grenarna och den separata
Docker-testvolymen bevaras. Kör ingen gallring av dessa historiska punkter.
Den aktuella driftsättningsjournalens refererade lokala backup
måste finnas kvar på exakt sökväg. Skriv inte Restic-lösenord, OAuth-token
eller återställningskitet i Git eller chatt.

Slutlig optimering 2026-12-11 har ett separat, uttryckligt godkännande för
gamla projekt-`.local` och fem namngivna äldre backupkataloger; resultat och
undantag dokumenteras i `docs/granskning-74-slutlig-optimering-2026-12-11/`.
Detta godkännande gäller inte andra lokala data eller de två äldre worktrees
som granskats. Framtida lokala driftsättningspunkter får frigöras först efter
sju dagar från en ny driftsättning, en nyare komplett backup som har
återställningsverifierats hos båda leverantörerna och en färsk privat
incident-, migrations- och offlinekögranskning. Aktuell journalpunkt skyddas
alltid. Externa `historical`- och `deployment`-punkter får inte glömmas av
lokal retention. `backup-hydrate-deployment.py` hämtar en skyddad extern
punkt till en isolerad privat katalog; den utför aldrig produktionsrollback.

För den beständiga utvecklingsmiljön, testkonton, lokal katalog, Mailpit, Androidportar och full Linux/PostgreSQL-testning: läs `docs/utvecklingsmiljo.md`. Kör `npm run dev:status` före start. `dev:setup` och `dev:start` bevarar data; `dev:reset -- --plans` är den uttryckliga återställningen. Katalogen delas mellan worktrees via `~/.matrik-development` och uppdateras med `catalog:import` eller `catalog:update`. `catalog:export` skapar ett verifierat paket med publicerad och redaktionell data. Produktionssättning ingår inte i dessa kommandon.

`npm run release:verify -- --target FULL_SHA` kör hela Linux/PostgreSQL-testsviten, `test:backup`, produktionsbygget och npm:s runtime-installation för den exakta, rena HEAD-revisionen. Det skriver en privat lokal kandidat under `.local/verified-releases/`; DEV kan ändra den och den är aldrig betrodd eller signerad produktionsverifiering. Verifiering, commit och push startar aldrig produktion.

`npm run prod:deploy` tar inga argument: det läser ren, committad Git-HEAD och skapar endast en begäran via `/run/matrik-deployer/request.sock`. DEV-uttaget får aldrig godkänna, starta jobb eller köra kommandon. Knappen och vanlig DEV-/systemadministratörsinloggning ger ingen operatörsbehörighet. Godkännande ska komma från separat TOTP-skyddad driftportal och en färsk Ed25519-signatur ska binda exakt målrevision, produktionsbas, verifieringsattestering, källträd och artefakt. Den rootägda `/usr/local/sbin/matrik-install` tar inga argument; dess enda sudoersregel får inte ge generell sudo. Den kontrollerar signaturer igen, kopierar/hashkontrollerar artefakten, växlar en fast versionspekare och återställer kod vid felaktig hälsa. DEV:s `release:verify` är en lokal, skrivbar kandidat och får inte användas som betrodd verifiering.

På den här datorn saknas fortfarande separata `matrik-dev`, `matrik-verify`, `matrik-deploy` och `matrik-prod` OS-identiteter, deployer-/verifierartjänsternas produktionskoppling och betrodd signerad releaseleverans. DEV och produktion kör under Oscars UID. Root-hjälparen är implementerad och testad i en isolerad Linuxmiljö men inte installerad eller aktiverad. Därför är den riktiga knappen och `npm run prod:deploy` blockerade. Den nya installationsvägen kör inga databasmigreringar eller backupoperationer; diff-/migrations-/backupgrinden måste kopplas in innan den kan godkänna berörda releaser. Rollback och reconcile saknar fortsatt separat signerad behörighetsväg. Använd aldrig simuleringsflaggan mot en verklig arbetskopia. Ändra inte Quire-statusar.

Den nuvarande `production-action.js` utför själv Git-checkout, fasta `systemctl`/`npm`-anrop och filkopiering i produktionsarbetskatalogen. Den får därför inte installeras eller köras som deployeridentitet, och deployer får inte ges skrivbehörighet till produktionskod eller generella kommandorättigheter. Aktivering kräver en separat root-skyddad, fast installationskomponent med en snäv artefakt-/releaseväg; detta saknas fortfarande. En giltig simulatorpassering eller signerad fil ensam får inte användas för att aktivera skarp drift.

Vid start av ett utvecklingsuppdrag ska Codex:

1. Kontrollera aktuell arbetskatalog, Git-branch, HEAD och remote.
2. Identifiera om arbetskopian används av en lokal produktionstjänst. Om produktionsåtkomst finns, kontrollera även produktionens revision och tjänstens arbetskatalog.
3. Hämta aktuell information från GitHub och kontrollera eventuella nyare relevanta ändringar på remote.
4. Jämföra utvecklingsgrenen med känd produktionsrevision när den uppgiften är tillgänglig. Redovisa när produktionsrevisionen inte kan verifieras.
5. Identifiera och bevara ocommittade ändringar.
6. Säkerställa att den befintliga testsviten finns kvar.

Saknad åtkomst till produktionsservern är inte ett hinder för lokal analys, implementation, tester, commit eller push av en utvecklingsgren. Fortsätt med den överenskomna utvecklingsgrenen och tillgänglig kodhistorik; redovisa osäkerheten utan att påstå att produktionen har verifierats. En känd skillnad mot produktionen ska bedömas i förhållande till uppdraget; införliva relevanta ändringar innan arbete som beror på dem. Använd aldrig en äldre lokal checkout som utgångspunkt enbart för att den råkar vara den öppnade arbetskatalogen.

Innan driftsättning eller annan åtgärd som ändrar en produktionsinstallation eller produktionsdata ska produktionsrevision, tjänstens arbetskatalog och relevanta skillnader verifieras. Säkerställ då att utvecklingsgrenen innehåller senaste produktionsändringarna eller att skillnaderna hanterats uttryckligen. Commit eller push till en gren med automatisk driftsättning räknas också som en produktionsåtgärd.

Saknad lokal `.env`, databas eller privata data begränsar vilka integrationstester som kan köras, men blockerar inte oberoende kodarbete eller tester som fungerar utan dem. Beskriv de konkreta verifieringsgränserna.

Om uppdraget hänvisar till otillgängliga externa uppgifter eller tidigare beslut, försök läsa dem med tillgängliga verktyg och fråga efter just den information som saknas. Fortsätt under tiden med de delar som är tydligt specificerade och oberoende av informationen. Hitta inte på krav och implementera inte beroende delar innan nödvändiga beslut är kända.

## Utveckling och produktion på olika datorer

Instruktionerna i denna fil gäller på alla datorer. Maskinspecifika uppgifter kan finnas i den Git-ignorerade `.local/environment.md`; läs den om den finns och verifiera uppgifterna mot den faktiska miljön. Spara inga hemligheter i miljöbeskrivningen. Saknad miljöbeskrivning betyder att miljön behöver identifieras, inte att datorn automatiskt är en utvecklings- eller produktionsserver.

### Identifiera miljön före start och test

- Kontrollera operativsystem, arbetskopia, branch, HEAD, startskript, körande Matrik-processer och vilka portar de använder. Kontrollera vilken arbetskopia och revision en befintlig tjänst kör. En tidigare chatts server behöver inte fortfarande vara igång.
- `https://matrik.se` är produktionsadressen. Besök där testar den driftsatta versionen. För att testa en lokal ändring ska testadressen kunna kopplas till just den arbetskopia och process som kör ändringen. Detta gäller även när utveckling sker på samma dator som produktionen.
- Om datorn också kör produktion: använd en separat arbetskopia för utveckling och egna portar, databas och lokal datakatalog. Starta inte en andra version mot produktionsdata. Kontrollera om den öppnade arbetskopian används av produktion innan branchbyte, installation av beroenden eller ombyggnad.
- Välj utvecklingsgren utifrån uppdraget och verifierad kodhistorik. Anta varken att `main` är aktuell eller att grenen med senaste commitdatum är rätt. Om produktionsrevisionen inte går att verifiera, redovisa det och håll den osäkerheten åtskild från vad som faktiskt verifierats lokalt. Produktionsbyte kräver fortfarande driftkontrollerna ovan.

### Start och åtkomst för lokal utveckling

- Läs `README.md`, `.env.example` och `docs/drift-omgang-d.md`. Kontrollera privat konfiguration utan att skriva ut hemligheter. Git innehåller kod; databas, OAuth-uppgifter och publicerad receptkatalog behöver ordnas separat. Använd separata utvecklingsdata eller en uttryckligen överenskommen anslutning till befintlig server. Skrivningar mot produktionen påverkar riktiga konton och hushåll.
- Installera beroenden med `npm ci` vid behov. `npm run dev` startar normalt frontend på `http://127.0.0.1:5173/` och API på `http://127.0.0.1:4173/`. Vite vidarebefordrar `/api` och `/auth` till API-servern. Kontrollera aktuell konfiguration och startlogg; Vite kan välja en annan port. Om API-porten behöver ändras måste även Vites proxy anpassas. Avsluta inte en okänd process bara för att en port är upptagen.
- Kontrollera frontend, `/api/status` och de funktioner uppdraget berör. HTTP 200 för startsidan visar inte att inloggning, databas och recept fungerar. Rapportera vilken adress, revision och datamiljö som faktiskt testats.
- För Android via USB: kontrollera `adb devices`, välj rätt enhet och vidarebefordra de faktiska portarna med exempelvis `adb -s SERIAL reverse tcp:5173 tcp:5173` och `adb -s SERIAL reverse tcp:4173 tcp:4173`. Öppna den lokala frontendadressen i telefonens webbläsare. USB-kopplingen och servern måste vara aktiva. För åtkomst via nätverk eller HTTPS, följ projektets driftinstruktioner och verifiera vilken installation adressen leder till.
- Kontrollera om ADB redan är installerat innan installation. På Windows kan en äldre terminal behöva läsa om PATH efter installation av Platform-Tools.

## Android-testning

Det finns i regel en fysisk Android-enhet ansluten till utvecklingsdatorn. Kontrollera `adb devices` och använd enheten för relevanta tester, särskilt PWA-installation, Chrome-omdirigeringar och mobil layout. Enheten är avsedd för Codex tester och får användas självständigt med normalt omdöme. Undvik att ändra privata konton, radera användardata eller störa andra appar när det inte behövs för testet.

Inför driftsättning ska Codex på nytt kontrollera att inga senare produktionsändringar skrivs över eller förloras. Bevara produktionsdata och verifiera komplett backup och återställning enligt driftinstruktionerna.

## Granskningsunderlag vid leverans

För varje kommande utvecklingsuppdrag ska Codex samla relevant granskningsunderlag i en tydligt namngiven mapp med högst 20 filer totalt. Ta med relevanta bilder när layout eller visuellt beteende ändras, gärna både desktop och mobil. Återanvänd gärna skärmbilder som tagits under verifieringen, om de håller tillräcklig kvalitet.

Spara skärmbilder som PNG utan förlustkomprimering. Ta desktopbilder i tillräckligt hög faktisk upplösning för att text och detaljer ska vara skarpa vid normal visning; använd gärna högre enhetspixeltäthet när bilden tas. Kontrollera bildmått och läsbarhet i originalstorlek före leverans. Förstora inte en suddig eller lågupplöst bild som ersättning för en ny skärmbild.

Visa normalt bara ett språk i bilderna, i regel svenska. Ta med bilder från ett annat språk när de visar en särskild skillnad, en möjlig layoutavvikelse eller något annat som behöver granskas. Lägg också relevanta rapporter i samma mapp.

Spara även det slutliga svaret i mappen som `SVAR.md` innan svaret skickas i chatten. Använd Markdown så att rubriker, listor, tabeller, länkar och annan formatering bevaras. Filen ska innehålla samma sakuppgifter som svaret i chatten och räknas in i gränsen på 20 filer. Kontrollera filantalet och länka till mappen och `SVAR.md` i slutsvaret.
