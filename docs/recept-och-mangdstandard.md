# Matrik: standard för recept och mängder

Denna standard gäller nya och ändrade recept, ingredienser, översättningar och mängdregler. Läs den före redaktionellt arbete och ändringar i mängdmotorn. Använd samma bedömning för människor och AI. Receptets råvarumängd är utgångspunkten; visning, skalning och inköp använder den gemensamma motorn.

Detta är den auktoritativa källan för gällande principer. Historiska rapporter beskriver beslut vid respektive tillfälle. När ett beslut ersätts uppdateras denna standard och berörda regler och tester. [Exempelsamlingen](recept-och-mangdexempel.md) tillämpar principerna och underhålls tillsammans med dem.

## Recept och register

* Ge receptet ett tydligt namn, typ, grundportioner, aktiv och total tid, ingredienslista och ordnade steg. Skriv vad som görs, med vilken råvara, när den tillsätts och hur färdigt resultat känns igen. Skriv en kort version som går att laga efter och en utförlig version med tider, temperaturer och hållpunkter. Båda ska beskriva samma mängder och alternativ.
* Återanvänd ett befintligt ingrediens-ID när råvaran faktiskt är densamma. Skapa ett nytt för en annan produkt eller tillagning som påverkar mängd, pris eller användning. Skilj exempelvis okokt ris från färdigkokt ris. Registrera svenskt och spanskt namn, naturlig enhet, profil och inköpsuppgifter. Kontrollera dubbletter och alternativ innan publicering.
* Välj mått som går att mäta i köket. Kött och potatis passar i g eller kg, mjölk och grädde ofta i dl, små kryddmängder i krm eller tsk. Vitlök anges i klyftor, bröd i stycken eller skivor när det är relevant. 1 msk = 15 ml, 1 tsk = 5 ml, 1 krm = 1 ml, 1 dl = 100 ml. Vikt och volym är olika dimensioner.
* Hushållsspecifika råvaror hör till behörigt hushåll. Publicera inte privata namn eller anteckningar i det globala registret. Äldre privata poster utan känt ägarskap bevaras tills ägarskapet är klarlagt.

## Precision och skalning

Behåll grundvärdet och skala proportionellt från grundportionerna. Den praktiska mängden väljs med ingrediensens profil, användning och mängdintervall. En avrundning måste rymmas inom både absolut och relativ tolerans. Behåll exakt värde om inget praktiskt steg passar. En positiv mängd får aldrig avrundas till noll. Fasta mängder och mängder per person ska anges med rätt skalningstyp.

Kulinarisk och praktisk användbarhet väger tyngre än onödig matematisk precision. Bedöm om själva mängden behöver precisionen. Vid stekning kan 2 msk olja vara bättre än 2 msk + 1 tsk när skillnaden saknar betydelse. I en känslig deg kan samma skillnad påverka resultatet. Välj ett genomtänkt grundvärde redan när receptet skapas och dokumentera känsliga undantag.

Grundreceptet ska ha rimliga proportioner, naturliga enheter och mätbara mängder vid angivet portionstal. Kontrollera smak, konsistens, utbyte och tillagningsmetod. Mängdmotorns avrundning hjälper vid skalning och presentation. Redaktionellt olämpliga grundvärden ska rättas vid källan efter bedömning.

Se [exempelsamlingen](recept-och-mangdexempel.md) för praktiska val och motiverade undantag.

Version 5 jämför flera mått på båda sidor om den teoretiska mängden. Redan naturliga mängder bevaras när de är lämpliga. Grundreceptet behåller avsiktliga mängder och ändras genom redaktionell granskning. En projicerad uppskattad volymreferens eller dokumenterad risomräkning kan förenklas med motorns beslut. Fasta mängder förblir fasta.

## Rangordning i version 5

Motorn beräknar först den exakta mängden från grundreceptet. Den bestämmer sedan ingrediensens roll och jämför närliggande kandidater i naturliga köksmått med det exakta värdet som reserv. Kandidater utanför både den relativa och absoluta gränsen tas bort. Poängen kombinerar mätningens enkelhet och relativ avvikelse. Likvärdiga alternativ avgörs av mindre avvikelse. En exakt multipel får ingen automatisk förtur.

Rollerna omfattar huvudingrediens, grönsak, tillbehör, garnering, smaksättning, salt, vätska, bindemedel, struktur, stekfett, fett i receptet, jäsmedel, hela eller delbara stycken, fast mängd och precisionskänsliga råvaror. Ingrediensprofilen ger en standardroll. En uttrycklig roll på raden eller ett motiverat receptundantag i mängdadministrationen kan ange en annan användning. Administrativa receptundantag har företräde. Vid osäkerhet används en försiktig roll. Namn och recepttyp kan ge en preliminär bedömning som behöver redaktionell granskning.

Gränser och mått finns i `data/quantity-v5.json`. Exempelvis tillåter huvudingrediens högst 12 procent och 100 g för vikt. Tillbehör har en snävare relativ gräns på 4 procent. Delbara stycken och bindemedel i antal kan tillåta 35 procent inom en halv enhet. Salt har högst 5 procent och 0,625 ml vid avrundning nedåt för volym. Uppåt gäller 3 procent och 0,25 ml. Båda gränserna måste hållas. Jäsmedel och strukturbildande ingredienser har snävare gränser. Gränserna är startvärden för granskning och kan behöva skärpas i känsliga recept.

Viktiga par, exempelvis ströbröd och mjölk eller färs och tacokrydda, bedöms gemensamt. Modellen jämför förändringen i relationen med parets tolerans. Kända par identifieras försiktigt och andra kan anges med ingrediens-ID och motivering i mängdkonfigurationens proportionsgrupper. Vid konflikt behålls säkrare värden eller exakta reserver och kontrollen kan varna. Granska viktiga samband även när inget par identifierats.

Välj mellan ml, cl, dl och liter samt g och kg efter mätbarhet. Använd helst ett mått och minimera antalet mätmoment. Föredra hela och halva mängder när funktionen tillåter det. Fjärdedelar, åttondelar och kombinerade mått behöver särskilda skäl. För små kryddmängder kan exempelvis 3¾ krm visas som ¾ tsk och 2½ krm som ½ tsk. Behåll 4 krm som 4 krm. Detta ändrar enheten utan att ändra mängden. Bevara redan naturliga mängder. Normal avrundning ger inte prefixet ”ca”. Visa tekniska referenser och avrundningsbeslut i administrationen. Ingrediensnamnet visas en gång, separat från mängden.

Matlagning tillåter ofta grövre steg för stekfett, grönsaker och stora viktmängder. Bakning, jäsmedel och känsliga kryddor kräver snävare regler. Ange användningsundantag när samma råvara fungerar olika i deg och stekpanna. Hela stycken kan behöva avrundas uppåt; delbara lökar, citroner och skivor får använda lämpliga delar. Dela ägg genom att vispa och mäta när det behövs. Smaka av salt, chili och andra känsliga kryddor.

Kontrollera även 1–12, 24, 50 och 100 portioner. Ugnsyta, stekomgångar och tillagningstid skalar inte automatiskt med råvarorna. Ange omgångar och kontrollpunkter. Fasta tider och temperaturer är inte ingrediensmängder.

## Förpackningar och omräkning

Använd vikt eller volym i receptet när innehållet är känt. En burk, påse eller ett paket är ingen universell mängd. Registrera produkt, marknad, nettovikt, eventuell avrunnen vikt, källa och referensens räckvidd. Tomater kan anges i nettovikt; bönor som ska hällas av anges i avrunna gram. En burk kokosmjölk kan vara 250 eller 400 ml. Bevara ett okänt äldre mått som en granskningsfråga tills storleken är känd.

Dokumentera ingrediens, från och till, faktor, källa, om värdet är exakt eller uppskattat, osäkerhet och godkännande. Granska källan innan faktorn aktiveras. Omräkning inom samma måttfamilj är exakt; gram till dl kräver råvaruspecifik densitet. Ris kan visas i dl med dokumenterad sortfaktor eller en godkänd ingrediensspecifik omräkning. Behåll gram när underlag saknas. Färdig tacokrydda anges primärt i gram. Ett kompletterande skedmått kräver dokumenterad produktfaktor. M007 använder en uppskattad referens på 28 g. Bacon behåller vikt som grund och kan visas som 1 paket (140 g) eller 1½ paket (210 g) med dokumenterad referens. Kokosmjölk visas normalt i dl i svenska recept. Se [källor och beslut](granskning-mangder-omgang3-2026-12-17/FORPACKNINGAR.md).

## Instruktioner och språk

Använd strukturerade referenser till ingrediensens praktiska mängd: hel mängd, andel, delmängd eller återstod. Delar får inte tillsammans överstiga totalen. Fasta mängder ska vara uttryckligen fasta. Vid ändrad text måste referenser granskas på nytt; källfingeravtrycket hindrar gamla referenser från att appliceras på ny text. Behåll kvalitativa fördelningar när exakt förhållande saknas. Exempel: M060 använder drygt hälften av grädden till gratängen och resten till såsen. 3 dl och 2 dl kan provas innan ett exakt beslut fattas. För D013 kan 0,5 dl och 0,25 dl socker provsmakas; lika delar ändrar såsens sötma.

Svenska och spanska ska använda samma mängder, val och instruktioner. Kontrollera båda korta och långa texterna, decimaltecken och enhetsord. Exempel: 1 msk motsvarar 1 cucharada sopera och 1 tsk 1 cucharadita. Översätt råvaran efter betydelse och marknad. Granska ny text och nya ingrediensnamn i översättningsregistren; en befintlig översättning kan sluta matcha när källtexten ändras.

## Lager, inköp och pris

Summera praktiska mängder per stabilt ingrediens-ID och kompatibel enhetsfamilj. Använd endast godkända omräkningar mellan familjer. Dra av inventerat och redan inköpt i basenheter före köpavrundning. Exempel: 210 g behövs, 100 g finns hemma, ett paket på 125 g täcker återstående 110 g. Överskott läggs inte automatiskt i lager. Exempelvis kan 1½ gul lök i receptet kräva inköp av 2 gula lökar när inget finns hemma. Beräkna pris på rätt mängd och prisbas; saknat pris eller faktor ska synas som en lucka. Alternativ har eget ID, mängd, enhet, skalning och vid behov tillagningsanpassning. Räkna bara valt alternativ. Efter smak och stekfett kan markeras kontrollera hemma.

## Granskning och publicering

### Arbetsflöde för enskilda recept och batcher

1. Bestäm rättens typ, antal portioner, förväntat utbyte, tider och metod. Utforma ett rimligt grundrecept och granska känsliga proportioner. Provlagning kan behövas.
2. Matcha råvaror mot registret med stabila ID:n. Granska möjliga dubbletter, råvarans tillstånd, naturlig enhet och profil. Lägg till nya råvaror med källa, inköpsuppgifter och svenska och spanska namn. Dokumentera och godkänn eventuella omräkningar.
3. Ange alternativ med egna mängder, enheter och tillagningsanpassningar. Skriv full och kort instruktion med strukturerade mängdreferenser där de behövs. Kontrollera att delmängder och återstod stämmer.
4. Översätt till spanska och granska båda språkens namn, mängder, instruktioner och alternativ. Registrera nya översättningar i projektets översättningsregister.
5. Kör kontrollen för grundportioner och flera andra portionstal. Granska praktiska mått, hela stycken, omgångar och känsliga råvaror. Kontrollera lageravdrag, köpstorlek och pris med valt alternativ. Notera saknade priser.
6. För batcher, validera varje recept och ny ingrediens samt dubbletter inom batchen och mot katalogen. Granska konflikter och varningar i importens dry-run. Spara granskningsbeslut och källor privat när underlaget innehåller privata uppgifter.
7. Rätta fel, bedöm varningar och dokumentera motiverade undantag. Granska importplanen innan godkänd import. Publicera genom ordinarie flöde och kontrollera resultatet på nytt. En godkänd import och katalogpublicering är separata steg.

### Kontrollernas täckning

| Krav | Automatiskt stöd | Redaktionellt eller återstående |
|---|---|---|
| Enhet, mängd och portioner | Fel för okänd enhet, ogiltig mängd och portioner | Naturlig enhet och rimliga proportioner bedöms av redaktör |
| Precision och skalning | Varning för många decimaler och svårmätta värden vid flera portionstal | Smak, funktion och känslig bakning kräver bedömning |
| Profil och förpackning | Varning för automatisk profil och okänd storlek | Produkt, marknad och faktisk förpackning måste styrkas |
| Omräkning | Konfiguration och källor kontrolleras, ej godkända faktorer flaggas | Godkännande av källa och räckvidd är redaktionellt |
| Instruktioner | Strukturerade referenser valideras, numerisk fri text flaggas | Fullständig semantisk jämförelse av fria texter saknar stöd |
| Svenska och spanska | Saknade kända översättningar flaggas | Språkets riktighet och nya översättningar kräver granskning |
| Lager, inköp och pris | Gemensam motor och befintliga tester; katalogkontroll kan granska pris om priser skickas med | Verkligt lager, produktpris och köpbeslut kräver aktuella uppgifter |
| Grundrecept | Opraktisk precision flaggas | Kulinarisk kvalitet och provlagning kräver bedömning |

Kontrollen används vid receptredigering, API-sparande, importplanering och publicering av ändrade katalogposter. Katalogkommandot kan köras på exporter i ordinarie kvalitetsarbete. Regressionstester körs med `npm test`. Exporter med verkliga data hålls utanför Git. Katalogimport till DEV validerar ändrade poster före byte av katalog och stoppar strukturella fel. Varningar redovisas i manifestet och kräver redaktionell bedömning. Nya batchverktyg ska använda den gemensamma kontrollen före skrivning. Fri text kräver redaktionell granskning.

För ordinarie automatiserade körningar kan `MATRIK_QUALITY_CATALOG` peka på en privat katalogfil. Då kör `npm test` även katalogkontrollen. Utan filen hoppas just detta prov över. `quality:check` visar detaljer och använder katalogens priser när de finns. Kontrollera varningar separat även när exitkoden är noll.

Kvalitetsundantag sparas som JSON i kolumnen Kvalitetsundantag på Rätter eller Ingredienser. Redigeraren och API:t sparar kod, varningens text, berört ingrediens-ID, motivering, granskare, tid och fingeravtryck av innehåll och regler. Ett ändrat recept eller ändrade regler gör beslutet inaktuellt och kräver ny granskning. Ändringar av andra delar av mängdkonfigurationen kan också kräva omprövning. Strukturella fel kan aldrig undantas. Importen bevarar giltiga beslut och flaggar inaktuella fingeravtryck. Katalogexport och publicering bevarar fälten för offentliga poster. Hushållsspecifika uppgifter skyddas av katalogens vanliga åtkomstfilter.

## Ändra standarden

Vid ett nytt principbeslut: dokumentera skäl och exempel här, uppdatera register och regler i `data/culinary-quantity.json` och `data/quantity-v5.json` och vid behov mängdprofilerna, uppdatera kontrollen i `shared/recipe-quality.js` och lägg till regressioner i `test/`. Kontrollera kompatibilitet med sparade konfigurationsversioner och provkör representativa portionstal, språk, lager och inköp. Granska konsekvenser för befintlig katalog innan regler aktiveras. Höj qualityStandardRevision när kontrollernas principer ändras så att tidigare undantag behöver omprövas. Administrativa regler versionshanteras. Ändra inte historiska kvitton.

## Underlag

Beslut och motiv kommer från [omgång 1](granskning-mangder-2026-12-17/ARKITEKTUR.md), [omgång 2](granskning-mangder-omgang2-2026-12-17/ARKITEKTUR.md) och [omgång 3](granskning-mangder-omgang3-2026-12-17/ARKITEKTUR.md). Historiska register och receptgranskningar ligger kvar i respektive granskningsmapp. Motorn finns i `shared/quantity-engine.js`, köksreglerna i `shared/culinary-quantity.js`, instruktionsreferenserna i `shared/instruction-quantities.js` och inköpslogiken i `shared/shopping-list.js`.

## Jämförande kataloggranskning

Kör `node scripts/compare-quantity-versions.js --catalog ABSOLUT_FIL --baseline FULL_SHA --output PRIVAT_KATALOG` från en ren revision. Verktyget läser katalogen utan att skriva till den och använder den offentliga projektionen. Underlaget anger båda revisionerna och katalogens hash. Det innehåller radresultat för 1–12, 24, 50 och 100 portioner, referensfall och katalogens kvalitetsvarningar. Förvara resultatet privat. Enkelhetsklassningen är en indikator och kulinarisk förbättring kräver redaktionell bedömning.

Strukturellt ogiltiga roller är fel. Varningar om grundmått, portionsserier och proportioner kräver granskning. Ett godkänt kvalitetsundantag behöver skäl och ett aktuellt fingeravtryck. Känsliga proportioner och fria instruktioners innebörd behöver fortfarande bedömas av en människa. Kör oberoende referensfall och portionsserier när rangordning eller toleranser ändras.


### Redaktionell korrigering av en importerad DEV-katalog

V5:s redaktionella granskning finns i `data/editorial-v5-review.json`. Planen innehåller källvärden, ändringar och motiv. Den gäller den granskade katalogen och kan användas igen när en import återställer äldre värden. Ändrade källvärden stoppar tillämpningen för ny bedömning. En ny katalog ska alltid granskas innan planen används.

Kör `node scripts/apply-editorial-review.js --input ABSOLUT_KATALOGFIL` för kontroll. Från ren, aktiv kanonisk DEV kan `node scripts/apply-editorial-review.js --apply-dev` tillämpa planen på den lokala publicerade DEV-kopian. En privat kopia av föregående katalog och manifest sparas utanför den publicerade katalogen. Kontrollera katalogen och de båda språken efteråt. Verktyget ändrar inga Google Sheets eller produktionsdata. DEV-import och DEV-publicering återapplicerar den versionshanterade planen på ursprungsvärdena. Om källan har ändrats på ett annat sätt stoppas tillämpningen för ny bedömning. Produktionspublicering använder inte detta DEV-tillägg.

Vid ny granskning ska varje varning klassas som grundrecept, ingrediensregister, generell motorlogik, motiverad precision eller behov av underlag. Kontrollera särskilt salt, jäsmedel och bindning i bakning. Testa källskydd, upprepad tillämpning, översättningar, instruktionsreferenser och inköpsutfall vid nya korrigeringar.

### Redaktionell slutgranskning med version 5

Bedöm grundreceptet före skalningen. En naturlig grundmängd behöver ingen ändring bara för att kontrollen föreslår ett annat mått. Exempelvis kan 2½ msk mjöl vara lämpligt i en redning. Vid 120 g ost kan vikt vara mer användbar än antal skivor. Bacon har vikt som underliggande mängd. En dokumenterad referensförpackning kan användas för presentation.

Dokumentera receptspecifika roller när råvarans funktion kräver det. I M049 följer buljongtärningarna vattenmängden och kan delas. I M007 följer tacokryddans gram färsmängden. Dessa beslut finns i `data/quantity-v5.json` och har regressionstester. Förpackningsreferenser beskriver en vald produkt och ska inte antas gälla andra produkter.

För salt kan 1,313 tsk visas som 1¼ tsk och 15,625 ml som 1 msk när receptets saltbalans medger det. Kandidaterna ryms inom både relativ och absolut gräns. När salt avrundas nedåt mer än 0,25 ml väljs volymkandidater i steg om 1,25 ml. Tidigare tillåtna mått bevaras. I känsliga recept kan en precisionsroll eller ett motiverat receptundantag behövas. Smaka av när det är möjligt.

### Produktunderlag och förvaltning av källor

Produktreferenserna i `data/culinary-quantity.json` gäller namngivna produkter på svensk marknad. Källor, observerade priser, datum och begränsningar finns i `data/product-reference-evidence.json`. Priserna är uppskattningar från återförsäljarens visning och aktiveras inte som aktuella inköpspriser. Kontrollera pris och förpackning vid köp. Nettovikt omfattar normalt innehållet i lagen, medan avrunnen vikt avser den avrunna råvaran. Använd aldrig en vikt som volym utan godkänd faktor. Produktreferenser väljs uttryckligen och är inte universella förpackningsstorlekar.

Google Sheets är i dag en extern redaktionell källa. Recept, ingredienser, alternativ, taggar och förberedelser läses därifrån, bilder hämtas från Drive och översättningar samt standardprofiler versionshanteras i projektet. Pris- och mängdkonfiguration har egna lagringsvägar. Redigerings-API:t kan skriva till Sheets när det är konfigurerat. Kontrollera miljö och behörighet före användning. Inga Sheet-skrivningar ingår i DEV-planen.

Rekommendationen är att göra Matriks redaktionella databas auktoritativ efter en separat beslutad migrering. Bevara stabila ID:n, versionshistorik, granskningsbeslut och källversioner. Läs framtida externa importer till ett granskningsläge och jämför tidigare källa, lokal version och ny källa. Bevara lokala ändringar när källan är oförändrad. Stoppa motstridiga ändringar och borttagningar för redaktionellt beslut. Publicera först efter validering. Börja med att exportera och jämföra data, verifiera återställning och besluta om övergången. Ändra inte Sheets automatiskt.

Tills dess fungerar den versionshanterade DEV-planen som ett begränsat skydd för de granskade ändringarna. Nya redaktionella korrigeringar måste registreras med källvärden och motiv i planen eller hanteras genom ett separat godkänt källflöde. Importskyddet omfattar inte godtyckliga ändringar i en extern datakälla. Direktredigering av den lokala publicerade katalogfilen är ingen beständig redigeringsmetod. En fullständig lokal redaktionell databas och trevägssammanslagning är ännu inte implementerade.

För nya recept och ingredienser gäller arbetsflödet ovan även vid batchimport. Granska grundmått, profiler, källor, båda språken och portionsserier före publicering. Strukturella fel stoppar importen. Vid källkonflikt ska en redaktör avgöra vilket värde som gäller innan planen uppdateras.
