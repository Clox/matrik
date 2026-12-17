# Leverans – mängdhantering omgång 4

Mängdmotorn har uppdaterats med praktisk precision, dokumenterade förpackningsreferenser och kumulativ fördelning av delmängder. Tacokrydda anges i gram och bacon i vikt med valfri referenspresentation. Receptlayouten använder tillgänglig bredd. Administrationsvyn visar beräkningsunderlaget.

Granskningen omfattar 190 ingredienser och 76 recept. 13 050 mängdberäkningar och 4 560 instruktionsrenderingar kontrollerades. Chrome kontrollerade 608 receptvyer och fem skärmbredder utan observerade JavaScript-fel eller horisontella överflöden. Full testsvit, backupstester och byggkontroll ingår i leveransverifieringen.

Osäkra förpackningar för tacochips och kokosmjölk kräver redaktionellt beslut. M060 och D013 behåller kvalitativa delmängder där säkert underlag saknas. Produktionssättning kräver separat godkännande. PROD lämnas oförändrad.

Granskningsunderlaget finns i denna mapp. Se SAMMANFATTNING.md, REGISTER.md, RECEPTGRANSKNING.md, PROFILER.md, FORE-EFTER.md, VERIFIERING.md och BESLUT.md samt bilderna desktop.png, surfplatta.png och mobil.png. DEV-revisionen är den commit som innehåller denna rapport och redovisas med fullständig SHA i leveranssvaret.

## Separat arbete med permanent standard

# Standardens tidigare verifiering

Den [permanenta standarden](../recept-och-mangdstandard.md) och [exempelsamlingen](../recept-och-mangdexempel.md) är uppdaterade. Mängdmotorn prioriterar praktiska mått enligt profiler och toleranser. Kvalitetsundantag sparas i Sheet med motivering, granskare, tid och fingeravtryck. Ändrat innehåll eller ändrade regler kräver omprövning. Strukturella fel kan inte undantas.

Kontrollerna används vid redigering, API, import och publicering. Katalogkontrollen körs även via `MATRIK_QUALITY_CATALOG`. Redaktionell bedömning behövs för smak, fria instruktioner och produktuppgifter. Fullständig semantisk textkontroll saknar tekniskt stöd.

Den lokala utvecklingskatalogens offentliga projektion granskades skrivskyddat med 76 recept och 189 ingredienser. Inga blockerande fel eller konfigurationsfel hittades. Varningarna var 18 saknade standardenheter, 11 okända förpackningar, 4 saknade prisunderlag, 4 svårmätta grundmängder och 1 svårmätt skalad mängd. De har inte automatiskt godkänts. Sheet-omläsning och import har testats med syntetiska data. Ingen verklig Sheet-skrivning utfördes.

Den fullständiga verifieringen med separat PostgreSQL-miljö gav 312 godkända och 1 överhoppat test. `release:verify` verifierade slutrevisionens tester, backupkontroller, bygge och runtime-installation. Bygget lyckades med en varning om stora JavaScript-filer. Den nya kvalitetsvyn granskades i [desktop](kvalitetskontroll-desktop.png) och [mobil](kvalitetskontroll-mobil.png) med syntetiska data i en lokal förhandsvy.

PROD är oförändrad. GitHub kunde inte nås från körmiljön, så inga remoteändringar kunde verifieras eller skickas.
