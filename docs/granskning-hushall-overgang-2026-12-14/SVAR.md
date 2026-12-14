# Slutresultat

Uppdraget är slutfört. PROD driftsattes 2026-12-14 på revision `bdb01461e1a082f84f32eb9de6390fae271cb6d6`. Tjänsten kör från rätt produktionskatalog, produktionskopian är ren och webb, API och databas passerar hälsokontrollen. DEV startades om till den integrerade appkoden på `77b075c`; webben och API:t svarade `200`, PostgreSQL och Mailpit var friska och den separata utvecklingsdatan bevarades. Efter omstarten har utvecklingsgrenen fått endast dokumentationscommitten; den ändrade inte appkoden som körs i DEV.

## Migrering och produktionsdata

Migrering 006 kördes i den första hushållsreleasen, efter en komplett verifierad backup och efter ett kort kontrollerat stopp av den gamla appservern. En vilande schemafas är kompatibel med den gamla servern; backfill och aktivering är det inte. Eftersom Matrik har en aktiv appserver valdes kontrollerat driftstopp framför blue/green. Den gamla servern får inte återstartas efter aktivering. Övergång och kodåtergång provades i isolerad PostgreSQL-miljö. Ingen produktionsdata återställdes.

Före migreringen avslutades endast `iphone-test@matrik.se`:s medlemskap i `Mitt hushåll`. Kontot behölls och dess medlemskap i `Hem` och `Hem 2` är opåverkade. I PROD verifierades:

- Yessicas riktiga Google-konto och medlemskap förekommer en gång i `Mitt hushåll`, med en automatisk aktiv personkoppling.
- Aktiva personer: Oscar, Yessica, Celine, Mirelle och Viktoria.
- Aktiva medlemskap utan aktiv personkoppling: 0.
- Omdömen och omdömshistorik i hushållet: 11 respektive 9 rader, bevarade.
- Testkontots medlemskap i `Mitt hushåll`: 0; övriga aktiva hushåll: `Hem` och `Hem 2`.

Personliga omdömen för en automatisk person och regeln som blockerar lossning av automatiska kopplingar täcks av regressionstesterna. Kontouppgiftsdialogen och personlistan visades på fysisk Android i DEV med syntetiska konton. Dialogen visade e-post, inloggningsmetod och anslutningsdatum från ägarvyn. Ingen personlig PROD-inloggning användes; den driftsatta artefakten byggdes från samma verifierade appkod.

## Backup, drift och tester

Den kompletta redaktionella backupen `2026-12-14T22-16-54-658Z` återlästes och databasverifierades från både Google Drive och Dropbox. Den lokala rollbackmarkören och de två externa målen passerar deployment-statuskontrollen. Före migrering 006 fanns även en separat komplett verifierad backup. Tidigare veckobackup misslyckades när den överlappade den dagliga körningen och låset gav `Errno 11`; veckotimern flyttades lokalt till måndag 04.00 med upp till 15 minuters jitter. Den ofullständiga körningen bevarades; ingen retention kördes. Google OAuth visade `invalid_client` vid rclone-auktoriseringen; det interaktiva auktoriseringssteget slutfördes och de efterföljande uppladdningarna, integritetskontrollerna och återläsningarna lyckades.

`prod:status` hade `EACCES` i Codex körmiljö när den läste `/proc/<pid>/cwd`. En separat utvecklingsverktygsfix återkör endast detta fall i en `systemd --user`-enhet under samma konto och gör sedan samma processkatalogkontroll. `prod:status` och `prod:check` passerar; inga rättigheter breddades. Fixen ingår inte i hushållsreleasens produktionskod.

Slutlig `release:verify` kördes efter att kod och dokumentation var committade och pushade, mot exakt den rena HEAD-revisionen: 252 tester totalt, 251 passerade, 0 misslyckades och 1 avsiktlig skip; backupverktygstester, produktionsbygge och runtime-installation passerade. Skippen är det separata root-only-testet för den pausade fleridentitetsinstallatören; det kräver root och `MATRIK_INSTALLER_UID_TEST=1`. Den installeraren ingår inte i hushållsreleasen eller `prod:deploy` och påverkar inte de testade migrationerna, kontomodellen eller driftsättningen. Vite gav en icke-blockerande varning om huvud-JavaScript-filen (960,86 kB minifierad, 286,80 kB gzip); bygget passerade.

## Repo och kvarstående begränsningar

Hushållsreleasen byggdes separat från PROD:s `4dee47c` och pushades på `codex/household-prod-release`; pausad portal-/identitetskod följde inte med. Ändringarna integrerades och pushades även till utvecklingsgrenen `codex/matrik-shopping-hierarchy`. Befintliga ocommittade backup- och hemlighetshanteringsändringar i utvecklingskopian bevarades. PROD:s appkod står på `bdb0146`.

Statuskontrollen av den integrerade utvecklingsgrenen klassade den som utökad risk på grund av befintliga pausade och skyddade drift-/behörighetsändringar. Från utvecklingsarbetskopian är den inte redo som direkt produktionsmål: produktionskatalogen/processen kunde inte verifieras för målrevisionen och Node.js-huvudversionen skiljer sig från målmiljön. Den grenen driftsattes inte. Hushållskorrigeringen driftsattes från den isolerade releasegrenen ovan.

Den enda UI-begränsningen är att kontouppgiftsdialogen verifierades i DEV med syntetisk ägarinloggning, inte i en personlig PROD-session. ADB hittade både USB- och trådlös Android-enhet; när flera enheter är anslutna måste rätt enhet väljas uttryckligen. `systemctl --user --failed` visade två orelaterade PDF-rensningstjänster; inga Matrik-tjänster var i felläge och Matriks ordinarie hälsokontroller passerade.
