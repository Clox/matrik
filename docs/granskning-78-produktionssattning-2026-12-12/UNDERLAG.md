# Matrik #78 – granskningsunderlag

Datum: 2026-12-12
Gren: `codex/matrik-shopping-hierarchy`

## Verifierat läge

- `npm run prod:status` och `npm run prod:check` visar aktiv produktion på `/home/oscar/projects/matrik-production`, med tjänstens och processens katalog på samma plats. Körande revision är `fb306f5ed5c16dfd59a776909ce0c334895100e9`; produktionsarbetskatalogen är ren. `prod:check` bekräftar att utvecklingsgrenen härstammar från produktionen.
- DEV använder den separata databasen `matrik_dev` och lokala portar 5184/4184. Inga produktionsdata, produktionsbackupper eller retention har ändrats av arbetet.
- Historikens senaste tillgängliga deploypost går från `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139` till `fb306f5ed5c16dfd59a776909ce0c334895100e9` och avslutas `2026-12-12T10:46:30.513Z`. Den hänvisade backupmanifesttiden är `2026-12-12T10:33:17.813Z`, alltså **13 min 12,700 s** mellan backupens tidsstämpel och den loggade avslutningen.
- Produktionsjournalen har inte starttid eller varaktighet per moment. Den tillgängliga tidsdifferensen kan därför inte förklara den rapporterade arbetstiden på cirka 50 minuter, och visar inte hur lång själva kodväxlingen tog.

## Ändringar

- `release:verify` binder fullständig ren Git-SHA, Node/PostgreSQL-testsvit, separat Python-testsvit för backupverktygen, produktionsbygge, miljöversioner, tidsmätning och filvisa SHA-256-kontrollsummor till en privat, återanvändbar byggartefakt. Underlaget gäller exakt SHA och löper ut efter sju dagar.
- `production-flow.js` återanvänder verifierat bygge. Normal risk kontrollerar den journalrefererade lokala rollbackpunkten, aktuella operativa och redaktionella kopior hos både Google Drive och Dropbox, diskutrymme, kompatibilitet och revision. Den kör inte om full testsvit eller bygge, skapar ingen full redaktionell backup och laddar inte ned externa repositoryn. Föregående `dist` sparas för kodåtergång.
- Konservativ riskklassning använder både filvägar och tillagt kodinnehåll. Utökad risk kräver komplett backup och verifiering före bytet; migrationer blockeras tills en exakt kompatibilitetsbedömning finns. Automatisk rollback återställer aldrig databasen. Utökad manuell kodrollback kräver ny verifierad backup och lika dataavtryck.
- Deploy-knappen är endast monterad i DEV. Den visar målrevision, produktionsrevision och kontroller, kräver revisionskod i bekräftelsedialogen och visar beständig jobbstatus efter återanslutning. Terminalkommandot använder samma flöde. Produktions-API-rutter monteras bara i utvecklingsmiljö.
- Per-steg tider och status skrivs till privata jobbposter och produktionsjournalen. Mätningen omfattar bland annat hämtning av origin, produktionskontroller, verifiering, risk- och migrationsgranskning, disk/backup, kodbyte, omstart, hälsa och journalföring.

## Säkerhetsgräns före aktivering

Runnern, systemd-installationen och operatörslistan är inte skapade eller aktiverade. DEV-tjänstens systemd-isolering döljer produktionskatalogen för DEV-processen och API:t kan bara skicka begränsade status-/jobb-/startmeddelanden över ett privat Unix-uttag. Runnern accepterar fasta operationer, exakt SHA och startar ingen godtycklig shell-kommandorad.

Runnern startad med den dokumenterade användaren skulle dela lokal Linux-identitet med DEV-tjänsten. Operatörslistan skulle ligga i en katalog som den identiteten kan ändra, så detta ger inte en oberoende behörighetsgräns. Före framtida aktivering behöver Oscar ta ställning till separat OS-identitet, filåtkomst och en auktorisering som DEV-processen inte kan skriva. API:t tar inte emot produktionshemligheter, men runnern behöver fortfarande säker åtkomst till produktionsmiljön. Lösningen är därför lämnad avstängd för granskning.

## Verifiering

- Riktad deployment/evidence/UI-testsvit: 22 tester passerade.
- Full Linux/PostgreSQL-testsvit: 219 tester passerade i slutlig `release:verify`.
- Backupverktygstester (`test_backup*.py`): 12 tester passerade.
- Produktionsbygget passerade. Vite rapporterar den befintliga huvud-JS-chunken på cirka 961 kB över sin 500 kB-varningsgräns; det är en varning, inte ett byggfel.
- Chrome-screenshots togs på 1280×720 desktop och 390×844 mobil. CUA bekräftade att den syntetiska bekräftelseknappen kräver rätt revisionskod och att förhandsvisningen visar att ingen produktionsåtgärd startades.
- Varken faktisk deploy/rollback, runneraktivering eller produktionsbackup kördes. Därför finns ingen ny uppmätt produktionstid; verkliga momenttider börjar samlas först efter separat godkännande och aktivering.

## Bilder

![DEV-knapp på desktop](desktop-knapp.png)

![Bekräftelsedialog på desktop](desktop-bekraftelse.png)

![Pågående status på mobil](mobil-status.png)
