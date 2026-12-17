# Verifiering

## Automatiskt

- Full Linux/PostgreSQL-svit med 280 godkända tester körd i isolerad DEV-profil med tillfällig testdatabas.
- Backupverktygens 27 tester och policykontroll godkända. Ingen gallring kördes mot verkliga backuper.
- Produktionsbygget godkänt. Vite varnar för storleken på huvudpaketet.
- Nya tester täcker kolumngränser, månad och år, blandade måltidsstatusar, validering av kontopreferenser och översättningsreserv.
- PostgreSQL-testet kontrollerar att två konton i samma hushåll behåller separata receptinställningar.

## Chrome

Automatiserade kontroller i riktig Google Chrome mot den isolerade DEV-instansen på port 29181. Testerna använde den publicerade katalogens receptbilder och syntetiska hushåll.

- 1600 × 1000 gav sju kolumner. Vid 1080–1160 px visades sex och vid 1180–1200 px sju i den granskade vyn.
- Den 17 december 2026 låg i torsdagskolumnen. Januari började i fredagskolumnen. Tidigare och Idag använder samma kalenderankare som förut.
- Inventeringskalendern visade maträtt och dessert på samma datum. Statusmarkeringarna har separata färger och linjer. Grupper med samma typ och status visar antal.
- Kortvy och listvy testades på desktop och mobil. Sökning, typfilter, direktlänk, sidomenyn och webbläsarens bakåtknapp kontrollerades. Återgång återställde även scrollpositionen.
- Byte mellan svenska och spanska ändrade receptinnehållet medan gränssnittet förblev på svenska. Sex portioner och en avbockad ingrediens bevarades.
- Separata konton visade separata visnings- och språkpreferenser. Reservtext för saknad översättning testades även automatiskt.
- Mobil 390 × 844, smal mobil 320 × 700, surfplatta 768 × 1024 och liggande 1024 × 768 kontrollerades. Ingen horisontell dokumentöverrullning observerades i dessa vyer.
- Tidigare och Idag fungerade. DEV-markeringen doldes i samma vy på desktop och mobil. Kontrollerade elementgränser för sidhuvud, navigering, huvudvy och kalender var identiska.

## Bilder

01 och 02 visar samma planeringsvy med och utan DEV-markering. 03 visar sex kolumner. 04 och 12 visar inventeringskalendern. 05–07 visar desktopbibliotek och detalj. 08 visar språkval. 09–11 visar mobilbibliotek och receptspråk. PNG-filerna är tagna i faktisk webbläsarupplösning.

Fysisk Android och externa inloggningar testades inte i denna omgång. Samtliga skrivningar gjordes i syntetisk DEV-data.
