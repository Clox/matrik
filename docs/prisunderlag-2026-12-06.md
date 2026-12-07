# Prisunderlag för utvecklingsomgång C

**Aktuell status:** se [slutförandet 7 december 2026](#slutförande-7-december-2026). Avsnitten nedan dokumenterar första implementationen och dess dåvarande luckor.

## Inventering och modell

Livearket lästes den 6 december 2026: 76 recept, 190 ingrediensrader med stabila numeriska ID:n. 188 ID:n används i recepten eller deras granskade alternativ. Två registrerade ID:n används inte. `Ingredienser` ger ID, kanoniskt namn, standardenhet och inköpsuppgifter. `Rätt-ingredienser` ger visningsnamn, receptmängd, enhet, skalningsregel och inköpsinformation per relation. Det finns ingen separat aliaslista; importen matchar normaliserade namn och receptrelationer kan ha ett särskilt visningsnamn. `Rätt-ingrediensalternativ` kopplar valbara alternativ till standardradens ID och lagrar alternativets egen mängd och enhet. Val för en måltid sparas i dess `choices`.

Inköpslistan summerar med stabila ID:n och kompatibla enheter. `g/kg` och `ml/cl/dl/l/msk/tsk` räknas om inom sin enhetsfamilj. Receptets skalningsregel och avrundning används före summering. Katalogen kommer från Google Sheets och sparas efter synk i webbläsarens offlinecache och IndexedDB; planering och inköp har egen lokal kö. Prisreferenser ingår nu i samma katalogsvar och fungerar därför offline efter första synk. Manuell prisändring lagras på servern i `.local/prices.json`, medan startvärden ligger i `data/prices.json`. Säkerhetskopiera även den lokala prisfilen vid flytt av installationen.

## Referenspriser

De 180 posterna i [`data/prices.json`](../data/prices.json) har produkt, förpackningspris, mängd, enhet, butik, källadress, datum och vid behov kommentar. Samtliga produktlänkar svarade vid kontroll den 6 december 2026. Produkterna och de ordinarie visade styckpriserna hämtades från [Mathem](https://www.mathem.se/se/). Kampanjpriser som krävde flerpack eller kundvillkor användes inte. Varierande vikt kan ge någon kronas skillnad. För konserver med avrunnen receptvikt användes butikens jämförpris för att härleda avrunnen mängd.

Av de 188 använda ID:na har 178 en verifierad produktreferens. Följande tio saknar en tillräckligt representativ produkt eller pris: `7` Smör/olja (sammansatt råvara), `108` vegetarisk hårdost, `119` kallt vatten, `134` cocktailbär, `141` benfri picnicbog, `142` benfri fläskbog, `156` oxbuljong, `158` saltfattig köttbuljong, `169` ghee och `178` guascas. Dessa har inte fått fabricerade belopp. Ytterligare 41 prissatta ID:n används i minst en receptrelation vars enhet ännu inte kan räknas om till produktens prisenhet på ett tillförlitligt sätt. Exempel är glass angiven i gram men såld i liter, ost eller bacon i skivor och lingonsylt i dl.

Kända, ingrediensspecifika mått kommer främst från [ICA:s omvandlingstabell](https://www.ica.se/artikel/omvandlingstabell/), bland annat mjöl, socker, salt, morot, paprika och tomat. Ströbröd använder [Recepten.se:s vikt per dl](https://www.recepten.se/info/stroebroed.html). Tomatpuré använder 15 g per msk enligt ett [RISE-rapportunderlag](https://www.vegme.se/wp-content/uploads/2020/08/resultatrapport-RISE-14-juli-2020.pdf). En vitlöksklyfta beräknas till cirka 4 g enligt [Unilever Food Solutions receptunderlag](https://www.unileverfoodsolutions.se/dam/ufs-se/sv/themes/kocklandslaget/Kocklandslagets_ssrecept.pdf). Måtten för finmalen svartpeppar, paprikapulver, oregano, timjan och gurkmeja är ungefärliga [ingrediensspecifika köksmått](https://foodbydrygast.com/sv/article/weight_vs_volume). Inga generella vikt–volym- eller styck–viktomräkningar görs.

## Receptresultat och prisnivåer

24 av 76 recept har med nuvarande underlag en fullständig beräkning. Exempel för fyra portioner: M007 Tacos cirka 217 kr totalt och 54 kr per portion; M003 Kycklingwok med currysås cirka 143 kr och 36 kr per portion; M012 Spaghetti med köttfärssås cirka 111 kr och 28 kr per portion; D001 Kladdkaka med vispad grädde cirka 52 kr och 13 kr per portion. För de övriga 52 visas ett känt delbelopp och antal ingrediensrader som saknar pris eller omräkning. Delbeloppet visas inte som fullständig kostnad.


## Presentation

Receptlistan visar kronor per portion i samma kompakta ID-rad när kostnaden är fullständig. Receptvyn visar pris per portion och total för tillfälligt portionsantal; vid luckor visas känt delbelopp. Planering har en expanderbar sammanfattning utanför kalendercellerna, med visad månad som förval och val för vald vecka, alla kommande eller eget intervall. Inköp visar planeringskostnad för det befintliga måltidsurvalet; beloppet beskrivs uttryckligen som värdet av använd ingrediensmängd, inte butikens inköpskostnad.

## Slutförande 7 december 2026

Den frysta katalogkopian från 6 december har 76 recept och 188 använda ingrediens-ID:n. Efter komplettering finns 188 av 188 använda ID:n med pris, 0 av 188 med saknad prisrelaterad omräkning och 76 av 76 recept med fullständig ungefärlig beräkning för förvalda ingredienser. Även alla registrerade användbara alternativ har fungerande prisomräkning. Två oanvända ID:n har också pris, så prisfilen innehåller 190 poster. Detta är en täckningskontroll av den granskade katalogversionen; nya recept eller alternativ kan kräva nytt underlag.

De tio tidigare luckorna har nu prisreferenser. `#7` använder [Eldorado rapsolja](https://www.mathem.se/se/products/10008-eldorado-rapsolja/) som dokumenterad standard för Smör/olja. `#119` har ett uttryckligt nollvärde för vanligt kranvatten. `#169` använder [Kung Markatta ghee](https://www.mathem.se/se/products/2509-kung-markatta-ghee-eko/). Övriga referenser och osäkerhet visas i administrationsvyn och i `data/prices.json`:

| ID | Referens | Bedömning |
|---|---|---|
| 108 | [Gran Moravia hårdost](https://www.mathem.se/se/products/24345-brazzale-gran-moravia-hardost-9m/) | Vegetarisk löpe enligt innehållet; utgången produkt, därför uppskattat referenspris. |
| 134 | [Dr. Oetker cocktailbär](https://www.mathem.se/se/products/49230-dr-oetker-cocktailbar-grona-dr-oetker/) | Utgången produkt; jämförbar prisnivå. |
| 141, 142 | [Scan benfri fläskkarré](https://www.mathem.se/se/products/2679-scan-flaskkarre-i-bit-benfri/) | Prisproxy för rå benfri picnicbog/fläskbog, inte identisk styckningsdetalj. |
| 156 | [Knorr mörk oxbuljong](https://www.mathem.se/se/products/4473-knorr-oxbuljong-mork/) | Förpackningens sex tärningar ger 3 liter; utgången produkt. |
| 158 | [Knorr mörk oxbuljong](https://www.mathem.se/se/products/4473-knorr-oxbuljong-mork/) | Prisproxy; produkten är **inte saltfattig**. |
| 178 | [Guascas Kiska 10 g hos La Straniera](https://www.lastranieraweb.it/cucina-colombiana/1584-hierbas-y-especias-kiska-guascas-10g.html) | Italienskt pris 2,99 €. Svenskt schablonpris 35 kr per 10 g med tillgänglighetspåslag; ingen svensk butik med verifierat pris hittades. |

Prisomräkningarna finns separat i `data/price-measures.json`, inklusive antagen mängd och kommentar per ID. De läses enbart av prisberäkningen. Inköpslistans säkrare enhetsregler i `shared/shopping-list.js` har inte ändrats. Administratören kan justera omräkningarna utan att ändra stabila ingrediens-ID:n eller receptrelationer. Grundpris, uppskattat referenspris och uppskattad omräkning visas var för sig i detaljvyn. Ett faktiskt saknat pris eller en omräkningslucka visas fortfarande som ofullständigt pris, aldrig som 0 kr.

[Detaljerade kostnadsspecifikationer för fem recept](prisspecifikation-2026-12-07.md) visar använda mängder, produkter, jämförpriser, omräkningar, radkostnader och totaler. Tacos är fortsatt cirka 217 kr för fyra portioner. Den största raden är 500 g nötfärs, 79 kr eller cirka 36 % av totalen. Tortillabröd, gräddfil, tacosås och chips används som hela angivna förpackningar/räkneenheter. Inget av dessa belopp är resultat av dubbelräkning. Den valda färsen är en vanlig 12-procentsprodukt till 158 kr/kg; en aktuell [liknande Mathem-produkt](https://www.mathem.se/se/products/65913-scan-notfars-12-vakuumforpackad/) ligger kring 162 kr/kg. Därför sänktes inte priset för att påverka totalsumman. Samtidigt är tacosreceptet rikt på tillbehör och en annan sammansättning kan ge lägre kostnad.

Manuella referenspriser sparas i `.local/prices.json` och manuella prisomräkningar i `.local/price-measures.json`. Vid läsning läggs dessa ovanpå versionshanterade startvärden, så uppdaterade startvärden skriver inte över ändringarna. `matrik-backup.timer` kör `scripts/backup-meal-plan.js` dagligen och säkerhetskopierar båda filerna om de finns, samt måltidsplanen. De 30 senaste per filtyp behålls. En isolerad automatisk kontroll skriver två manuella ändringar, tar backup, ändrar dem igen och återställer kopiorna utan att röra verklig installation. Efter synk följer prisreferenser och prisomräkningar med katalogens befintliga offlinecache. Administrativ redigering kräver fortfarande uppkoppling.

Den tidigare preliminära femgradiga receptkortsskalan är uppskjuten. Inga nivågränser har fastställts eller tryckfiler ändrats.
