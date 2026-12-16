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

För den beständiga utvecklingsmiljön, testkonton, lokal katalog, Mailpit, Androidportar och full Linux/PostgreSQL-testning: läs `docs/utvecklingsmiljo.md`. Kör `npm run dev:status` före start. `dev:setup` och `dev:start` bevarar data; `dev:reset -- --plans` är den uttryckliga återställningen. Den beständiga standardkatalogen `~/.matrik-development` tillhör endast den kanoniska branchen `codex/matrik-development`; parallella worktrees får egna profiler via `npm run dev:profile:create -- --name SLUG`. Uppdatera respektive publicerad katalog med `catalog:import` eller `catalog:update`. `catalog:export` skapar ett verifierat paket med publicerad och redaktionell data. Produktionssättning ingår inte i dessa kommandon.

`npm run release:verify -- --target FULL_SHA` kör hela Linux/PostgreSQL-testsviten, `test:backup`, produktionsbygget och npm:s runtime-installation för den exakta, rena HEAD-revisionen. Det skriver privat verifieringsunderlag och en hashad byggartefakt under `.local/verified-releases/`. `npm run prod:deploy` återanvänder dem endast när revision, tester, miljö och varje artefaktfil fortfarande verifieras; testsviten och bygget körs inte om. Underlaget är lokalt och ägs av Oscars konto, inte av en separat signerande verifieraridentitet.

**Permanent slutregel:** kör `npm run release:verify -- --target FULL_SHA` först efter den sista committen, inklusive dokumentation och överlämningsfiler. Kontrollera att underlag och byggartefakt gäller exakt slutlig `HEAD`. Gör ingen commit efter slutverifieringen utan att verifiera den nya revisionen på nytt. Push ändrar inte innehållet i committen och får göras efter verifieringen.

## Kanonisk utvecklingsgren och produktionsparitet

`codex/matrik-development` är den enda kanoniska utvecklingsgrenen och standard-DEV-tjänsten ska använda dess rena arbetskopia. Produktionsrevisionen är en förfader till grenen. `npm run dev:check-parity` kontrollerar den aktiva PROD-tjänstens arbetskatalog och revision, senaste driftsättningsjournalpost, standard-DEV-processens arbetskatalog samt att både lokal och pushad kanonisk gren innehåller den driftsatta PROD-revisionen. `prod:deploy` stoppar tidigt om den pushade kanoniska grenen saknar aktuell produktion.

Efter varje separat godkänd och genomförd produktionsrelease körs `npm run dev:integrate-production` från en ren kanonisk arbetskopia. Verktyget läser den aktiva PROD-revisionen och journalen, hämtar kanoniska origin-refen, integrerar exakt den journalförda revisionen och verifierar full testsvit, backuptester och bygge om en merge behövdes. Lägg till `-- --push` först när den integrerade utvecklingsgrenen är redo att publiceras till origin. Verktyget ändrar inte PROD. Kör `npm run dev:check-parity` efteråt. En release kan inte godkännas av `prod:deploy` förrän pariteten på origin är återställd.

För parallella uppgifter skapas en egen worktree från den kanoniska grenen och en unik DEV-profil: `npm run dev:profile:create -- --name SLUG`. Kör sedan `MATRIK_DEV_HOME="$HOME/.matrik-development-worktrees/SLUG" npm run dev:start` i uppgiftens worktree. Profilerna får egna portar, databasvolymer, testkonton och lokala filer. Kör start, status och stopp från samma worktree och med samma `MATRIK_DEV_HOME`. Dela aldrig standardprofilen mellan grenar. Pausade funktioner och säkerhetshärdningar hålls på namngivna separata grenar tills de uttryckligen har granskats och integrerats.

Offsite-återställningskontroller använder en tillfällig, unik PostgreSQL-container med `--network none`, utan publicerad port eller beständig volym; databasfilerna ligger på tmpfs. Containern startas, readiness-kontrolleras och tas bort av `backup-offsite.py`; gemensamt offsite-lås skyddar livscykeln. Efter avbrott städar nästa kontroll endast kvarlämnade containrar med Matrik-verktygets egen Docker-etikett. Ingen långlivad `matrik-restore-test`-container krävs. En redan uppladdad snapshot får återanvändas först efter kontroll av klass, källtagg, exakt källmanifesthash, återlästa filhashar och databasens räkningar/innehållsavtryck.

Det lokala terminalflödet kör `npm run prod:deploy` utan argument från den rena, committade utvecklingskopian. Det hämtar remote, kontrollerar produktionsrevision och tjänsteprocess, verifierat underlag, hashad artefakt, risk, migreringar, backupstatus och diskutrymme. Efter dessa kontroller visar det exakt produktions- och målrevision och kräver en interaktiv inmatning av `DRIFTSÄTT`. Normala kodändringar skapar ingen ny full backup; de kräver ändå att den journalrefererade lokala rollbackpunkten och de två externa backupmålen är aktuella. Utökad risk kräver en ny komplett backup före kodbyte. Hälsokontrollen verifierar tjänst, webb, API och databas; vid misslyckad hälsa återställs kod automatiskt endast när risk- och migrationsgrinden medger det. Ingen äldre produktionsdata återställs automatiskt. Terminalvägen använder varken DEV-API:t eller ett kommunikationsuttag.

Webbdriftsättning, TOTP-portal, driftauktoritetens tjänst och de fyra extra Linux-identiteterna är pausade. Deras redan utvecklade kod finns kvar men kopplas inte in i DEV eller `prod:deploy`. Manuella lokala kommandon är återställda: `npm run prod:rollback -- --target FULL_SHA --queues-clear` och `npm run prod:reconcile -- --target FULL_SHA --from FULL_SHA [--backup-dir PATH]`. Rollback kräver att senaste journalposten binder revisionsparet, att inga migreringar kördes, att offlineköerna kontrollerats, att hash för den sparade kodartefakten stämmer och att operatören skriver `ROLLBACK`. Vid utökad risk krävs en ny komplett backup vars dataavtryck matchar den skyddade backupen från före driftsättningen. Reconcile skriver endast journalen efter kontroll av frisk aktiv målrevision, exakt revisionspar, verifierat underlag, hashad rollbackartefakt och en lokal `AVSTÄM`-bekräftelse; utökad risk kräver den markerade kompletta backupen. Inget kommando återställer äldre produktionsdata. Vid misslyckad manuell rollback försöker verktyget återställa och hälsokontrollera den kod som kördes före försöket. Båda kräver ren kontrollarbetskopia och interaktiv lokal terminal. Kör aldrig `--simulate` mot en verklig arbetskopia. Genomför ingen verklig produktionssättning eller rollback utan separat uttryckligt godkännande. Ändra inte Quire-statusar.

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

## Språk och översättningar

Matriks spanska ska vara neutral latinamerikansk spanska. Använd tú för en enskild användare och ustedes för flera, med motsvarande verbformer. Undvik vosotros och dess böjningar, exempelvis añadid, podéis och vuestro. Följ samma språkval i gränssnitt, informationssidor, e-post och katalogtexter. Använd porción och porciones för portioner. Granska nya översättningar i sitt sammanhang.
