# Testprotokoll för utvecklingsomgång D, 2026-12-07

Detta protokoll beskriver den isolerade testfasen. Det senare produktionsbytet och dess slutliga kontroller finns i `docs/produktionsbyte-omgang-d-2026-12-07.md`.

## Miljö och datakopia

Implementation i separat Git-arbetskopia och PostgreSQL 17-container `matrik-d-test-pg` på `127.0.0.1:55432`. Produktionsservern och dess `.local/meal-plan.json` har inte ändrats. Testkopian av äldre plan och token importerades till `matrik_d_test` med en uttrycklig migreringsmarkör. En andra import med samma källa gjorde ingen ändring. Kontroll av hela JSONB-aggregatet, personernas ID och namn samt operations-ID:n godkändes. Planrevision 335, 11 måltider, 10 historiska inköpsomgångar, 3 personer, 1 aktuellt omdöme, 3 historiska omdömen och 95 operations-ID:n bevarades.

En lokal publicerad katalog skapades från redaktionellt Sheet/Drive: 76 recept, 190 ingredienser och 294 bildreferenser. Katalog och bilder gav HTTP 200 även när den redaktionella tokenfilen tillfälligt togs bort i testmiljön. Sheet exporterades som XLSX och Drive-mappen med 218 originalbilder kopierades till privat backup. Full backup innehåller SHA-256 för databasdump, lokalfilarkiv, XLSX, redaktionellt manifest och varje originalbild.

## Automatiska och API-tester

`npm test` med testdatabas: 133/133 godkända i den första körningen, 136/136 i den senaste regressionskörningen; inga överhoppade tester. `npm run build`: godkänt. `git diff --check`: godkänt. Databastesterna omfattar konto utan automatiskt hushåll, medlemskap och roll, kodens format/HMAC, engångsanvändning även vid samtidiga försök, återkallelse, utgången kod, försökstak, isolering, personkoppling, omdöme, sista ägare, stängning av hushåll och samtidig revisionskonflikt.

Separat HTTP-prov mot testservern godkände registrering, CSRF, nekad läsning och skrivning i annat hushåll, nekad global administration för vanlig ägare, inbjudan och återkallelse av medlemskap. Efter återkallelse fick det andra kontot HTTP 403 vid läsning av tidigare hushållsplan.

Full backup återställdes i en separat tillfällig databas och kontrollerades mot manifestet: 13 konton, 8 hushåll, 12 medlemskap, 5 personer, 2 aktuella omdömen, 3 historiska omdömen, 99 operations-ID:n, 11 måltider och 10 inköpshistorikposter vid tidpunkten. Därefter kördes även den dagliga backupvägen som själv tog en dump och verifierade återställning utan Google-export.

## Praktiskt webbläsarprov

I en lokal testwebbläsare verifierades två hushåll, växling, tom plan i det nya hushållet, sammanslagen rad när den äldre personposten kopplades till kontot och separat kontoavsnitt. Vid 320 och 390 px var dokumentbredden inom viewporten; växlare, inställningar och utloggning gick att nå. Detta var **simulerade mobilbredder**, inte prov på fysisk mobil.

När testanslutningen bröts ändrades standardportioner i testhushåll B från 4 till 7. Appen visade en väntande lokal åtgärd. Växling till ursprungshushållet visade fortsatt 4 portioner. Växling tillbaka visade 7 och den väntande åtgärden. Efter återanslutning synkroniserades ändringen automatiskt. PostgreSQL bekräftade B=7/revision 1 och ursprungshushållet=4/revision 335.

## Kvar före produktionsbyte

Provet med två separata verkliga Google-konton är genomfört enligt användarens rapport nedan. Innan produktionsbyte återstår att lösa lagringsplats för en färsk komplett backup, verifiera återställning och därefter upprepa migrerings-, säkerhets- och funktionstester. Produktionsbyte är inte genomfört i detta protokoll.

## Kompletterande prov på Linux Mint och OnePlus Nord 3

Användaren bekräftade att inga andra enheter har använt Matrik. Före bytet från äldre kod kontrollerades datorns aktiva Chrome-profil mot både den privata HTTPS-adressen och tidigare localhost-adressen. På HTTPS-adressen innehöll IndexedDB:s äldre kö 0 åtgärder och localStorage-kön saknades; på localhost fanns ingen sådan kö. Den installerade PWA:n på OnePlus Nord 3 kontrollerades direkt via Android Chromes utvecklarprotokoll: IndexedDB:s äldre kö innehöll 0 åtgärder och localStorage-kön saknades. Ingen webbläsar- eller appdata rensades. Den äldre serverns planfil hade revision 335 och SHA-256 `547bc8a33b9cde72605df4317ad1e2218c210465ca43d26e0b3ac23b4b5e3ca1` när den stoppades. En separat källkopia av operativa filer gjordes och kontrollsumman jämfördes. En upprepad importkontroll mot den färska källkopian verifierade hela planeringsaggregatet, personernas ID, namn och tidsstämplar, omdömen och deras ordning i historiken samt alla operations-ID:n och digestvärden. Den äldre tjänsten är stoppad medan testservern använder samma registrerade privata HTTPS-adress, men separat testdatabas och separata sessionsfiler.

Verklig Google-inloggning med det befintliga kontot lyckades både i datorns testwebbläsare och i den fysiska Android-PWA:n. Inloggningen begärde endast `openid email profile`. Den redaktionella tokenfilens ändringstid ligger före dessa inloggningar. Båda enheterna visade ursprungshushållet och det separata Testhushåll B; hushållsväxling på båda fungerade. Android visade fristående PWA-läge och aktiv service worker. Alla tre huvudvalen Planering, Inköp och Recept öppnades på telefonen. Receptvyn visade 76 recept och laddade lokala bilder.

I Testhushåll B lades recept M001 till den 7 december på datorn. Telefonen visade därefter samma måltid och planeringskostnad. På telefonen startades inventering av 14 ingredienser, en ingrediens markerades som hemma, och inköpslistan innehöll 13 varor. En vara markerades som köpt och ett delvis genomfört inköp registrerades; 12 varor låg kvar. Datorns vy visade direkt samma markering. Endast testhushållet ändrades.

Telefonens Wi-Fi och mobildata kopplades bort kortvarigt. En ändring av standardportioner i Testhushåll B från 7 till 8 skapade exakt en väntande åtgärd i dess hushållsbundna IndexedDB- och localStorage-kö. Efter återanslutning tömdes kön automatiskt; PostgreSQL visade Testhushåll B revision 8 och 8 portioner. Ursprungshushållet var oförändrat vid revision 335 och 4 portioner. Wi-Fi och mobildata återställdes till sina ursprungliga påslagna lägen.

Ett nytt verifierat operativt backup-prov efter dessa ändringar återställde databasen till en separat temporär databas och matchade både radräkningar och innehållsavtryck för samtliga 13 applikationstabeller. Det prövar även att nya PostgreSQL-ändringar kan bevaras före en eventuell rollback.

Telefonens installerade WebAPK startades därefter om helt med både Wi-Fi och mobildata avstängda. Den hämtade planeringen från den aktiva service workern och den lokala datacachen. Inköpslistan och receptvyn gick att öppna utan nät; receptvyn visade 76 recept och lokalt cachade bilder. Wi-Fi och mobildata återställdes och verifierades påslagna. Efter omstarten var både den äldre IndexedDB-kön och de nya hushållsbundna localStorage-köerna tomma. Testservern körs som separat tillfällig användartjänst `matrik-d-test.service` på den privata HTTPS-adressen. Den äldre `matrik.service` är fortsatt stoppad och dess planfil har samma SHA-256 som ovan.

## Regression: inbjudan till befintlig medlem

Användarens ordinarie konto öppnade en oanvänd inbjudan till Testhushåll B, där kontot redan är ägare. Före åtgärden visade klienten felaktigt bekräftelseknappen. Servern avvisade redan ett accepterande från befintlig medlem före ändring av medlemskap och kod, men förhandsvisningen saknade medlemsstatus. Förhandsvisningen returnerar nu hushållets ID och om den inloggade användaren redan är medlem. Klienten visar då information och knappen **Öppna hushållet**, utan bekräftelseknapp eller kontoredigering.

Ett nytt databastest körde tre samtidiga accepteranden med befintlig ägare. Samtliga avvisades med 409. Ägarrollen och synligheten var oförändrade, och kodens `used_at` och `used_by` var fortsatt tomma. En annan testanvändare kunde därefter acceptera samma kod som medlem. Den verkliga inbjudan till Testhushåll B kontrollerades separat efter UI-provet: `used_at` och `used_by` var tomma, hushållet hade fortfarande en aktiv medlem och en ägare.

Ytterligare ett samtidighetstest lät samma nya användare acceptera två olika koder till samma hushåll samtidigt. Exakt ett medlemskap skapades, ett anrop lyckades, det andra gav 409 och en kod förblev oanvänd. Databasens unika index för aktiva medlemskap hindrar dubbelregistrering även om anropen passerar medlemskontrollen samtidigt.

Bekräftelsedialogen granskades i webbläsaren med ett separat syntetiskt testhushåll och det befintliga inloggade kontot, utan att trycka på **Bekräfta och gå med**. Dialogen visar hushåll och roll en gång, använder gemensam kryssrute- och knappstil, visar inte kontots visningsnamn och visar valet om tidigare hushåll när andra synliga medlemskap finns. Vid simulerad mobilbredd 390 px höll sig dialog och knappar inom viewporten utan horisontell rullning.

## Slutförandeprov med andra Google-kontot och gränssnittsöversyn

Användaren provade Mirelles verkliga Google-konto och rapporterade godkänt för registrering med namnförslag, bevarad inbjudan genom registrering, avbruten inbjudan till välkomstvy utan hushåll, accepterad inbjudan till rätt kalender, medlemsvisning i Testhushåll B och utebliven automatisk koppling till person med samma namn. Dessa steg är användarrapporterade; de upprepades inte av agenten.

Google-identiteten föreslår nu bara första namnet, i första hand från `given_name`; kontots namn kan ändras vid registrering och senare under det egna avsnittet **Mitt konto**. En nyregistrerad användare som följer en inbjudan får ett andra registreringssteg för hushållsbekräftelse på sidan. Redan registrerade användare får fortsatt dialog. Välkomstvyn för konto utan hushåll har två val som öppnar formulär vid behov samt genvägar till recept, konto och utloggning. Hushållsinställningarna visar separat lista, aktivt hushåll, personer och avslutsåtgärder. Namnändring av hushåll är ägarstyrd på servern och bevarar hushållets ID.

I den inloggade testwebbläsaren verifierades att byte från Testhushåll B till Mitt hushåll ändrade rubrik, personlista och standardportioner till rätt hushåll. Testhushåll B valdes sedan tillbaka. Testhushåll B doldes och återvisades i växlaren; listan i inställningarna behöll hushållet, och växlaren visades bara när två hushåll var synliga. Ett separat temporärt hushåll fick nytt namn via pennknappen; nytt namn syntes i lista, rubrik och växlare. Ett annat temporärt hushåll med långt namn användes för responsivt prov. Båda temporära hushållen avslutades efteråt. Vid 320 och 390 px fanns ingen horisontell rullning; växlaren använde återstående bredd i toppraden och kortade långt namn först när det inte rymdes. Personlistans ellipsmeny provades vid 320 px och höll sig inom viewporten. På desktop låg växlaren på egen rad mellan logotyp/utloggning och huvudnavigationen utan överlappning.

Automatiska tester godkände ägarstyrd namnändring och nekad ändring för medlem/utomstående samt förnamnsförslag från Google. En separat React-renderingskontroll verifierade att välkomstvyn för konto utan hushåll visar de två huvudvalen och genvägarna utan öppna formulär samt att registreringsfältet är förifyllt men redigerbart. Den befintliga testsviten täcker personkoppling, medlemsbehörigheter, offlinekö och hushållsisolering. Produktionsbygget och service worker-genereringen lyckades. Vid detta kompletterande prov syntes ingen Android-enhet i `adb devices`; tidigare fysisk PWA/offline-kontroll gäller, men den nya toppraden har endast provats i simulerade mobilbredder. Det nya andra registreringssteget har inte återprovats interaktivt med ett tredje verkligt Google-konto. Efter UI-proven hade Mitt hushåll revision 335 och 4 standardportioner; Testhushåll B revision 8, 8 standardportioner och två aktiva medlemmar.

## Slutlig visuell justering av hushållsväxlaren

Växlarens knapp och meny fick mörkgrön bakgrund `#365443` med ljus text och ljusa ikoner. Samma typografi, rundning, husikon och nedåtpil används på mobil och desktop. På mobil mäts bredden efter namnet och kontrollen högerställs före inställningar och utloggning. På desktop ligger den fortsatt på egen rad och fyller sidospalten.

Layouten provades i testwebbläsaren vid 1280, 390 och 320 px med korta **Testhushåll B** och ett separat långt testnamn. På desktop fyllde kontrollen hela den 250 px breda sidospalten och låg under logotypen. Vid 390 px var den 147 px med kort namn och 218 px med långt namn; vid 320 px var den 147 respektive 148 px. Det korta namnet visades helt även vid 320 px. Det långa namnet använde hela lediga bredden och trunkerades. Kontrollen låg direkt före inställningsikonen, utan överlappning. Husikon, pil, text och meny kontrollerades visuellt. Växling från Testhushåll B till det långa testhushållet och tillbaka fungerade; det separata testhushållet avslutades efteråt. Dessa breddprov utfördes i simulerad webbläsarviewport; den fysiska Android-enheten var inte ansluten för denna sista CSS-justering.

Regressionssviten godkände 136 av 136 tester. Produktionsbygget inklusive service worker lyckades och `git diff --check` var utan anmärkning. Produktionsmigreringen är fortsatt spärrad tills en färsk komplett backup har fått säker lagringsplats och verifierad återställning enligt driftanvisningen.
