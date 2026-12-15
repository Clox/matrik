# Resultat: språkväljaren på inloggningssidan

## Ändring och visuell kontroll

Språkväljaren ligger nu i en responsiv rad ovanför det centrerade inloggningsinnehållet, i normalt dokumentflöde. Logotypens storleksregel, Google-inloggningen, formuläret och övriga länkar är bevarade. Det befintliga språkbytet fungerar åt båda håll.

Chrome kontrollerades med svenska och spanska vid 320, 360, 390, 430 och 1440 px. Språkväljarens och logotypens rektanglar överlappade inte; det uppmätta fria avståndet var 24 px i samtliga tio kombinationer. Inget horisontellt spill fanns efter den sista justeringen. Testerna använde Chromes responsiva viewport; en fysisk telefon behövdes inte.

## Tester och risk

- Regressionstestet för layouten: 1 godkänt.
- Full releaseverifiering på `2cf2b02ad7a078f9bb9616e8ac8aa38b2f27d0b5`: 248 tester godkända, 0 underkända, 0 skippade; 23 backuptester godkända; produktionsbygge och runtime-installation godkända; npm rapporterade 0 sårbarheter.
- Riskklassning: **normal**, utan särskilda riskorsaker. `release:scope` omfattade inloggningspresentation, layouttest och granskningsanteckningar. Inga autentiserings-, behörighets-, migrations- eller persistenta dataflöden ändrades.

## Push och PROD

- Releasegren `codex/login-language-spacing`, commit `2cf2b02ad7a078f9bb9616e8ac8aa38b2f27d0b5`, pushad.
- Utvecklingsgrenen `codex/matrik-shopping-hierarchy` uppdaterad och pushad med commit `0f40ea5`.
- PROD driftsattes från `aad5ea6847eeee379e6386ed0cdf3f5dd98b8578` till `2cf2b02ad7a078f9bb9616e8ac8aa38b2f27d0b5` via befintligt `prod:deploy`-flöde i code-only-läge.
- Inga migreringar kördes. Ingen ny fullbackup skapades; den lokala rollbackpunkten samt status hos Drive och Dropbox kontrollerades.
- Efteråt var PROD-tjänsten aktiv från rätt och ren arbetskatalog på målrevisionen. PROD `/`, DEV `/` och DEV `/api/status?probe=1` svarade HTTP 200. DEV-databasen var frisk.

Den aktiva, delade DEV-tjänsten lämnades på sin befintliga processrevision `5e1e6ca7f3fd0bdda21c5a405eb058ecd0122202`; den startades inte om från en annan arbetskopia eftersom den öppnade utvecklingskopian innehåller orelaterade lokala ändringar. Själva ändringen är pushad till utvecklingsgrenen och verifierades i en separat lokal förhandsvisning med ett simulerat utloggat status-svar.

## Uppmätt tidsåtgång

| Moment | Tid |
| --- | ---: |
| `prod:deploy` terminaltid (`time real`) | **21,399 s** |
| Deployflödets tidsatta steg från produktionskontroll till journalföring | 19,574 s |
| `release:verify` totalt | 70,846 s |

Deployflödets faser: fjärruppdatering 1,195 s; PROD-kontroll 0,554 s; verifieringsunderlag 0,891 s; risk-, migrations-, artefakt-, diskutrymmes- och backupkontroller tillsammans 0,100 s; operatörens `DRIFTSÄTT`-bekräftelse 12,547 s; installation och tjänsteomstart 1,084 s; hälsokontroll 4,397 s; journalföring 0,001 s. Den tidsatta interna totalen börjar efter fjärruppdateringen; terminaltidens återstående skillnad är npm-/skalstart och avslut.

Ingen export, uppladdning eller återställningsverifiering av ny backup behövdes vid normal risk. Deployens backupstatuskontroll tog 0,026 s.

Releaseverifieringen bestod av 37,264 s full Linux/PostgreSQL-testning, 0,700 s backuptester, 12,497 s byggsteg och 20,385 s runtime-installation.

## Granskningsunderlag

Detaljerade DOM-mätningar och verifieringsgränser finns i [VERIFIERING.md](VERIFIERING.md). Skärmbilder togs och granskades i webbläsaren för mobil- och datorformat, men browserverktygets säkerhetspolicy blockerade export till lokala PNG-filer. Därför innehåller granskningsmappen mätvärden och testrapport, inte bildfiler.

Den här rapporten skapades efter driftsättningen för att kunna ange uppmätt tidsåtgång. Den har pushats i en separat dokumentationscommit och ingår inte i PROD:s driftsatta runtime-revision `2cf2b02ad7a078f9bb9616e8ac8aa38b2f27d0b5`.
