# Kontomodell och PROD-övergång

Status: implementerat och driftsatt i PROD 2026-12-14. Den aktiva applikationsrevisionen är `bdb01461e1a082f84f32eb9de6390fae271cb6d6`.

## Konton, medlemskap och personer

Ett konto identifierar inloggningen. Ett aktivt medlemskap ger kontot åtkomst till ett hushåll. En person är hushållets profil för måltidsplanering och personliga omdömen. Databasen kräver nu att varje aktivt medlemskap har exakt en aktiv personkoppling till en icke arkiverad person i samma hushåll. Kontrollerna körs transaktionellt i databasen och gäller oavsett API-väg.

En personkoppling har proveniensen `automatic` eller `selected`. När ett aktivt medlemskap saknar koppling skapar aktiveringen en separat automatisk person med kontots visningsnamn. Namn används inte för att slå ihop personer. Automatiska personer kan inte kopplas loss. Om kontot väljer en ledig person ersätts den automatiska kopplingen och den gamla automatiska personen arkiveras; dess omdömen och historik behålls. En vald koppling kan ägaren eller medlemmen ångra enligt behörighetsreglerna; då skapas en ny automatisk person så att medlemskapet fortsatt har en profil.

Ägare kan öppna en skrivskyddad dialog med medlemmens e-postadress, inloggningsmetod och datum då kontot anslöt till hushållet. Den informationen visas inte för vanliga medlemmar.

## Migreringsordning och kompatibilitet

Matrik kör en enda aktiv applikationstjänst och har ingen etablerad blue/green-drift. Därför användes ett kort kontrollerat driftstopp i stället för att hålla två serverversioner aktiva genom aktiveringen.

Migrering 006 lägger först till kopplingens proveniens och en vilande databasregel. Den fasen är kompatibel med den äldre servern så länge regeln är avstängd. Efter att den gamla processen stoppats kör den nya servern personbackfill och aktiverar regeln i en transaktion före HTTP-trafik. Tabellås hindrar sena skrivningar under aktiveringen; misslyckad aktivering rullar tillbaka transaktionen. Denna lösning är inte bakåtkompatibel efter att regeln aktiverats: äldre kod får inte startas mot den aktiva regeln.

Övergången och kodåtergången verifierades i isolerad PostgreSQL-miljö med den gamla servern från produktionsbasen och den nya servern. Proven täcker vilande migrering medan den gamla servern kör, stopp/start, återaktivering, misslyckad aktivering, bevarade omdömen och en kontrollerad kodåtergång. Produktionsbackupen återlästes dessutom separat från både Google Drive och Dropbox. Ingen produktionsdatabas återställdes.

## PROD-resultat

Före migrering 006 avslutades endast `iphone-test@matrik.se`:s medlemskap i `Mitt hushåll`. Kontot behölls och dess aktiva medlemskap i `Hem` och `Hem 2` lämnades orörda. Testkontot hade inga beroenden som krävde att dess medlemskap i `Mitt hushåll` bevarades.

Yessicas riktiga Google-konto finns en gång i `Mitt hushåll` och fick en automatisk personpost. De aktiva personerna är Oscar, Yessica, Celine, Mirelle och Viktoria. Alla aktiva medlemskap i databasen har en aktiv personkoppling. Omdömen och omdömshistorik är bevarade; produktionsräkningarna i `Mitt hushåll` är 11 respektive 9.

Den första installationen av revision `d366e11` gav `404` för webbroten på grund av fel distributionskatalog, medan API:t svarade. Databasen och omdömena var intakta. Koden reparerades från den verifierade artefakten, och installationen korrigerades att alltid använda den verifierade `artifact/dist`. Därefter verifierades och journalfördes den redan aktiva revisionen utan att köra migreringen igen. Revision `bdb0146` driftsattes sedan från `d366e11` med ny fullständig backup, inga migreringar och godkända webb-, API-, databas- och tjänstekontroller.

Detaljerad granskning, backupresultat, revisioner, kontrollkommandon och PNG-bilder från Android finns i [granskningsunderlaget](granskning-hushall-overgang-2026-12-14/TEKNISKT.md). Slutligt användarsvar finns där i [SVAR.md](granskning-hushall-overgang-2026-12-14/SVAR.md).
