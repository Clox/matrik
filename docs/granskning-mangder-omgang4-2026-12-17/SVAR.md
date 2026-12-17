# Omgång 4

Den [permanenta standarden](../recept-och-mangdstandard.md) och [exempelsamlingen](../recept-och-mangdexempel.md) är uppdaterade. Mängdmotorn prioriterar praktiska mått enligt profiler och toleranser. Kvalitetsundantag sparas i Sheet med motivering, granskare, tid och fingeravtryck. Ändrat innehåll eller ändrade regler kräver omprövning. Strukturella fel kan inte undantas.

Kontrollerna används vid redigering, API, import och publicering. Katalogkontrollen körs även via `MATRIK_QUALITY_CATALOG`. Redaktionell bedömning behövs för smak, fria instruktioner och produktuppgifter. Fullständig semantisk textkontroll saknar tekniskt stöd.

Den lokala utvecklingskatalogens offentliga projektion granskades skrivskyddat med 76 recept och 189 ingredienser. Inga blockerande fel eller konfigurationsfel hittades. Varningarna var 18 saknade standardenheter, 11 okända förpackningar, 4 saknade prisunderlag, 4 svårmätta grundmängder och 1 svårmätt skalad mängd. De har inte automatiskt godkänts. Sheet-omläsning och import har testats med syntetiska data. Ingen verklig Sheet-skrivning utfördes.

Den fullständiga verifieringen med separat PostgreSQL-miljö gav 312 godkända och 1 överhoppat test. `release:verify` verifierade slutrevisionens tester, backupkontroller, bygge och runtime-installation. Bygget lyckades med en varning om stora JavaScript-filer. Den nya kvalitetsvyn granskades i [desktop](kvalitetskontroll-desktop.png) och [mobil](kvalitetskontroll-mobil.png) med syntetiska data i en lokal förhandsvy.

PROD är oförändrad. GitHub kunde inte nås från körmiljön, så inga remoteändringar kunde verifieras eller skickas.
