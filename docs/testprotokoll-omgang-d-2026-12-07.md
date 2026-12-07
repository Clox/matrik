# Testprotokoll för utvecklingsomgång D, 2026-12-07

## Miljö och datakopia

Implementation i separat Git-arbetskopia och PostgreSQL 17-container `matrik-d-test-pg` på `127.0.0.1:55432`. Produktionsservern och dess `.local/meal-plan.json` har inte ändrats. Testkopian av äldre plan och token importerades till `matrik_d_test` med en uttrycklig migreringsmarkör. En andra import med samma källa gjorde ingen ändring. Kontroll av hela JSONB-aggregatet, personernas ID och namn samt operations-ID:n godkändes. Planrevision 335, 11 måltider, 10 historiska inköpsomgångar, 3 personer, 1 aktuellt omdöme, 3 historiska omdömen och 95 operations-ID:n bevarades.

En lokal publicerad katalog skapades från redaktionellt Sheet/Drive: 76 recept, 190 ingredienser och 294 bildreferenser. Katalog och bilder gav HTTP 200 även när den redaktionella tokenfilen tillfälligt togs bort i testmiljön. Sheet exporterades som XLSX och Drive-mappen med 218 originalbilder kopierades till privat backup. Full backup innehåller SHA-256 för databasdump, lokalfilarkiv, XLSX, redaktionellt manifest och varje originalbild.

## Automatiska och API-tester

`npm test` med testdatabas: 133/133 godkända, inga överhoppade tester. `npm run build`: godkänt. `git diff --check`: godkänt. Databastesterna omfattar konto utan automatiskt hushåll, medlemskap och roll, kodens format/HMAC, engångsanvändning även vid samtidiga försök, återkallelse, utgången kod, försökstak, isolering, personkoppling, omdöme, sista ägare, stängning av hushåll och samtidig revisionskonflikt.

Separat HTTP-prov mot testservern godkände registrering, CSRF, nekad läsning och skrivning i annat hushåll, nekad global administration för vanlig ägare, inbjudan och återkallelse av medlemskap. Efter återkallelse fick det andra kontot HTTP 403 vid läsning av tidigare hushållsplan.

Full backup återställdes i en separat tillfällig databas och kontrollerades mot manifestet: 13 konton, 8 hushåll, 12 medlemskap, 5 personer, 2 aktuella omdömen, 3 historiska omdömen, 99 operations-ID:n, 11 måltider och 10 inköpshistorikposter vid tidpunkten. Därefter kördes även den dagliga backupvägen som själv tog en dump och verifierade återställning utan Google-export.

## Praktiskt webbläsarprov

I en lokal testwebbläsare verifierades två hushåll, växling, tom plan i det nya hushållet, sammanslagen rad när den äldre personposten kopplades till kontot och separat kontoavsnitt. Vid 320 och 390 px var dokumentbredden inom viewporten; växlare, inställningar och utloggning gick att nå. Detta var **simulerade mobilbredder**, inte prov på fysisk mobil.

När testanslutningen bröts ändrades standardportioner i testhushåll B från 4 till 7. Appen visade en väntande lokal åtgärd. Växling till ursprungshushållet visade fortsatt 4 portioner. Växling tillbaka visade 7 och den väntande åtgärden. Efter återanslutning synkroniserades ändringen automatiskt. PostgreSQL bekräftade B=7/revision 1 och ursprungshushållet=4/revision 335.

## Kvar före produktionsbyte

Den faktiska Google-registreringen och inbjudningslänken behöver provas med två separata verkliga konton/enheter; API-provet skapade isolerade testkonton och sessioner. Fysisk Android och iPhone/iPad fanns inte tillgängliga under testet. Varje enhet som använt gamla Matrik måste öppnas mot gamla servern och få sin offlinekö synkroniserad. Servern kan inte inventera köer på frånkopplade enheter. Ta därefter en färsk komplett produktionsbackup, stoppa skrivningar, importera en färsk kopia och upprepa migrerings-, säkerhets- och funktionstester. Produktionsbyte är inte genomfört i detta protokoll.
