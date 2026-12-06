# Prisunderlag för utvecklingsomgång C

## Inventering och modell

Livearket lästes den 6 december 2026: 76 recept, 190 ingrediensrader med stabila numeriska ID:n. 188 ID:n används i recepten eller deras granskade alternativ. Två registrerade ID:n används inte. `Ingredienser` ger ID, kanoniskt namn, standardenhet och inköpsuppgifter. `Rätt-ingredienser` ger visningsnamn, receptmängd, enhet, skalningsregel och inköpsinformation per relation. Det finns ingen separat aliaslista; importen matchar normaliserade namn och receptrelationer kan ha ett särskilt visningsnamn. `Rätt-ingrediensalternativ` kopplar valbara alternativ till standardradens ID och lagrar alternativets egen mängd och enhet. Val för en måltid sparas i dess `choices`.

Inköpslistan summerar med stabila ID:n och kompatibla enheter. `g/kg` och `ml/cl/dl/l/msk/tsk` räknas om inom sin enhetsfamilj. Receptets skalningsregel och avrundning används före summering. Katalogen kommer från Google Sheets och sparas efter synk i webbläsarens offlinecache och IndexedDB; planering och inköp har egen lokal kö. Prisreferenser ingår nu i samma katalogsvar och fungerar därför offline efter första synk. Manuell prisändring lagras på servern i `.local/prices.json`, medan startvärden ligger i `data/prices.json`. Säkerhetskopiera även den lokala prisfilen vid flytt av installationen.

## Referenspriser

De 180 posterna i [`data/prices.json`](../data/prices.json) har produkt, förpackningspris, mängd, enhet, butik, källadress, datum och vid behov kommentar. Samtliga produktlänkar svarade vid kontroll den 6 december 2026. Produkterna och de ordinarie visade styckpriserna hämtades från [Mathem](https://www.mathem.se/se/). Kampanjpriser som krävde flerpack eller kundvillkor användes inte. Varierande vikt kan ge någon kronas skillnad. För konserver med avrunnen receptvikt användes butikens jämförpris för att härleda avrunnen mängd.

Av de 188 använda ID:na har 178 en verifierad produktreferens. Följande tio saknar en tillräckligt representativ produkt eller pris: `7` Smör/olja (sammansatt råvara), `108` vegetarisk hårdost, `119` kallt vatten, `134` cocktailbär, `141` benfri picnicbog, `142` benfri fläskbog, `156` oxbuljong, `158` saltfattig köttbuljong, `169` ghee och `178` guascas. Dessa har inte fått fabricerade belopp. Ytterligare 41 prissatta ID:n används i minst en receptrelation vars enhet ännu inte kan räknas om till produktens prisenhet på ett tillförlitligt sätt. Exempel är glass angiven i gram men såld i liter, ost eller bacon i skivor och lingonsylt i dl.

Kända, ingrediensspecifika mått kommer främst från [ICA:s omvandlingstabell](https://www.ica.se/artikel/omvandlingstabell/), bland annat mjöl, socker, salt, morot, paprika och tomat. Ströbröd använder [Recepten.se:s vikt per dl](https://www.recepten.se/info/stroebroed.html). Tomatpuré använder 15 g per msk enligt ett [RISE-rapportunderlag](https://www.vegme.se/wp-content/uploads/2020/08/resultatrapport-RISE-14-juli-2020.pdf). En vitlöksklyfta beräknas till cirka 4 g enligt [Unilever Food Solutions receptunderlag](https://www.unileverfoodsolutions.se/dam/ufs-se/sv/themes/kocklandslaget/Kocklandslagets_ssrecept.pdf). Måtten för finmalen svartpeppar, paprikapulver, oregano, timjan och gurkmeja är ungefärliga [ingrediensspecifika köksmått](https://foodbydrygast.com/sv/article/weight_vs_volume). Inga generella vikt–volym- eller styck–viktomräkningar görs.

## Receptresultat och prisnivåer

24 av 76 recept har med nuvarande underlag en fullständig beräkning. Exempel för fyra portioner: M007 Tacos cirka 217 kr totalt och 54 kr per portion; M003 Kycklingwok med currysås cirka 143 kr och 36 kr per portion; M012 Spaghetti med köttfärssås cirka 111 kr och 28 kr per portion; D001 Kladdkaka med vispad grädde cirka 52 kr och 13 kr per portion. För de övriga 52 visas ett känt delbelopp och antal ingrediensrader som saknar pris eller omräkning. Delbeloppet visas inte som fullständig kostnad.

En **preliminär** femgradig skala för framtida receptkort kan vara: 1 under 15 kr/portion, 2 från 15 till under 25 kr, 3 från 25 till under 35 kr, 4 från 35 till under 40 kr och 5 från 40 kr. De 24 fullständiga recepten fördelas 4/7/6/3/4. Materialet är ännu för ofullständigt för att låsa gränser eller trycka dem på kort. Många desserter ligger i de lägre nivåerna och de dyrare maträtterna är överrepresenterade bland de ofullständiga recepten.

## Presentation

Receptlistan visar kronor per portion i samma kompakta ID-rad när kostnaden är fullständig. Receptvyn visar pris per portion och total för tillfälligt portionsantal; vid luckor visas känt delbelopp. Planering har en expanderbar sammanfattning utanför kalendercellerna, med visad månad som förval och val för vald vecka, alla kommande eller eget intervall. Inköp visar planeringskostnad för det befintliga måltidsurvalet; beloppet beskrivs uttryckligen som värdet av använd ingrediensmängd, inte butikens inköpskostnad.
