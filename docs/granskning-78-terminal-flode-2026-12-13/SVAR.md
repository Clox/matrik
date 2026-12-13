# Matrik #78 – terminaldriftsättning

## Resultat

Det lokala terminalflödet är färdigt i verifierad kodrevision `8adc9660f6cf4ef44d3a397532f0382e9615fb1c` (`codex/matrik-shopping-hierarchy`, pushad till origin). Kommandot är `npm run prod:deploy`. Det väljer aktuell ren HEAD, kontrollerar driftgrindar och visar exakt produktions- och målrevision. Operatören bekräftar en gång genom att skriva `DRIFTSÄTT`; ingen SHA behöver anges. Ingen verklig produktionssättning kördes.

Webbknappen och API-rutterna är bortkopplade. DEV-runnern och dess kommunikationsuttag startas inte. Den tidigare portal-, TOTP-, signerartjänst- och Linux-identitetsimplementationen finns kvar i Git men är pausad och påverkar inte terminalflödet.

## Kontroller

Kommandot kräver ren, committad HEAD som finns på origin och innehåller nuvarande produktionsrevision. Det verifierar aktiv tjänst och processkatalog, giltigt verifieringsunderlag för exakt SHA, att `source.tar` motsvarar Git-arkivet, hash för varje artefaktfil, målmiljö, risk, migreringar, diskutrymme och befintligt lokalt/externt backupskydd. Giltiga tester, bygge och artefakt återanvänds.

Normal kodrisk skapar ingen ny full backup. Utökad risk kräver en ny komplett backup och kontroll före kodbyte. Efter kodbyte kontrolleras tjänst, webb, API och databas. Säker kodrollback körs automatiskt vid felaktig hälsa endast när normal risk och avsaknad av migrering gör den säker. Äldre produktionsdata återställs aldrig automatiskt.

## Verifiering

- Slutverifiering för exakt revision: 234 tester, 233 godkända, 1 villkorligt UID-test överhoppat; backuptester 12/12; produktionsbygge och `npm ci --omit=dev` godkända. Total tid 43,321 s. En andra verifieringskörning återanvände underlag och artefakt (`reused: true`). Artefaktens SHA-256 är `2a18e35cbf4a4d1ab3b291b9db2844a549925baabb6c5ea644f24ebb3744897b`.
- Isolerat flödestest använde riktiga filkopior, en Node-tjänsteprocess, omstart och HTTP-hälsokontroll utan injicerade väntetider. Koduppdateringen tog 197 ms: verifiering 45 ms, filinstallation 26 ms, omstart 112 ms, hälsokontroll 14 ms, övriga mätta moment under 1 ms. Setup och städning ingår inte. Hälsoprovsfel återställde endast kod och bevarade datakontrollfilen.
- DEV-tjänsten kör nu revision `8adc966…`; dess privata testdata bevarades. Produktion är oförändrad och aktiv på `fb306f5ed5c16dfd59a776909ce0c334895100e9` i `/home/oscar/projects/matrik-production`.

## Begränsningar

Verifieringsunderlaget och artefakten är lokala och hashkontrollerade men inte signerade av en separat identitet. Skyddet följer den befintliga enanvändarmodellen och skyddar inte mot en komprometterad process under samma Linux-konto. Migreringsreleaser kräver en exakt granskad kompatibilitetsbedömning; manuella rollback- och reconcile-kommandon är pausade. Inga administratörsåtgärder krävs för terminalflödet.

Quire-statusar ändrades inte.
