# Förstudie av ingrediensmängder

## Omfattning och slutsats

Förstudien är skrivskyddad. Inga recept, ingrediensposter, beräkningsfunktioner eller mängdmigreringar har ändrats. Underlaget avser den publicerade DEV-katalogen den 17 december 2026. Registergranskningen innehåller samtliga 190 poster och 76 recept med enhetsreferenser och kandidater till fasta mängder i instruktionerna. Quire 83, 64 och 81 krävde inloggning och deras fullständiga innehåll kunde inte läsas. Uppgiftsbeskrivningens återgivning ligger till grund för förslaget.

Den säkra slutsatsen är att grundmängd, tillagningsmängd och inköpsmängd behöver separata representationer. Befintliga ID:n och portionsbaser ger en användbar grund. Rekommendationen är att införa en gemensam beräkningsmodul först efter beslut om avrundningsprofiler och historisk hantering.

## Nuvarande flöde

- `shared/cards.js` visar skalade mängder genom `scaledQuantity`. Fasta och personspecifika värden hanteras särskilt, hela enheter avrundas uppåt och numerisk avrundning kan förekomma. Presentationen begränsar decimaler. Receptets grundvärde används vid varje omräkning.
- `shared/shopping-list.js` beräknar `scaledAmount` från grundvärdet. Gruppering sker med ingrediensidentitet och enhetsfamilj. Massor och flera volymenheter normaliseras före summering. Källrader behålls för varje måltid. Vissa inköpsförpackningar kan beräknas från angiven storlek.
- `shared/meal-plan.js` använder behov, täckning och delmängder för inventering och inköp. Täckning knyts till måltid och behovsnyckel. Ändringar av måltider kan påverka tidigare täckning. Befintliga kvitton och historik måste granskas innan ny logik införs.
- `shared/pricing.js` beräknar pris per basenhet och kostnad för använd mängd. Ingrediensspecifika uppskattningar används när enhetsfamiljer skiljer sig. Saknade priser eller omräkningar ger en ofullständig kostnad. Prisdata beskriver referenspriser och ska fortsatt markeras som uppskattade.
- `src/CookingRecipe.jsx` visar instruktionstext från katalogen. Texten innehåller fasta mängder och visar en notis när portionsantalet ändras. Texten kan inte säkert skalas genom att ersätta siffror.

## Observationer

| Exempel | Risk och rekommenderad hantering |
|---|---|
| M001, ingrediens 3 | Två gula lökar för fyra portioner använder hela enheter och uppåtrundning. Vid tre portioner blir det matematiska behovet 1,5. En halv lök är praktiskt möjlig. |
| M007, 12 och 13 | Gurka och paprika är markerade som hela enheter. Vid en portion blir ¼ av grundmängden. Tillagningen kan behöva en delmängd medan inköpet behöver en hel. |
| M010, 40 | Ett ägg för fyra portioner. Två portioner ger ett halvt matematiskt ägg. Uppåtrundning förändrar proportionen. Bakning och bindning behöver särskild policy. |
| D001, 25 och 40 | Mjöl 1,5 dl och tre ägg för fyra portioner. Två portioner ger 0,75 dl mjöl och 1,5 ägg före avrundning. Bedöm äggvikt och bakningens tolerans innan automatisk avrundning. |
| M003, 28 och 29 | Kycklingfilé 600 g och ris 300 g. ID 29 förekommer också i dl. Risets volym och vikt kräver en verifierad ingrediensspecifik omräkning. |
| M009, 47 och 7 | Smör respektive Smör/olja förekommer i samma recept. Befintlig inköpskod har ett uttryckligt undantag för vissa smörrader. Slå inte samman namn automatiskt. |
| M013, 19 och 56 | Rödlök har redan 0,5 st, medan hamburgerbröd räknas i hela enheter. Gemensam avrundning för alla styckvaror skulle förlora denna skillnad. |
| 14, 98 och 111 | Tacokrydda förekommer i påse och msk, kokosmjölk i burk och ml, bacon i skivor och g. Förpackningsstorlek eller verifierad vikt per skiva krävs innan familjer får förenas. |
| 12, 22, 34, 46, 64, 67, 147 | Styck och vikt förekommer för samma ID. Kontrollera varje användning och lägg till uttryckligt godkänd omräkning vid behov. |
| 48 | Gröna ärtor förekommer i dl och g. Densitet beror på produkt och beredning. |
| M001 och M002 | Långtexten innehåller bland annat 700 g och 250 g respektive 900 g och 1 msk. Dessa tal är fasta i texten. Se även korttexten och delmomenten i registerbilagan. |
| D002, 120 | Frityrolja 1 l är markerad Fast. Frityrvolymen ska inte utan vidare räknas som förbrukad mängd eller köpas på nytt för varje måltid. |

Granskningen fann 812 huvudrader. 642 är proportionella, 167 använder hela enheter, två är fasta och en är personspecifik. 21 rader har ungefärlig mängd. Samma ID förekommer i flera enhetsfamiljer för 13 poster inklusive alternativ. Ingen exakt dubblett hittades efter enkel normalisering av registernamn. Synonymer och sammansatta namn kräver mänsklig granskning. Registerbilagans textträffar är kandidater till granskning. Den kontrollerar numeriska mått i båda textversionerna och kan missa utskrivna antal och indirekta mängder.

Köplistan känner igen flera exakta enheter men dess familjetabell saknar krm trots att prisberäkningen känner igen krm. En okänd enhet får en egen familj i köplistan. Det kan splittra kompatibla behov. Befintliga förpackningstexter förekommer även som intervall eller med ord, vilket gör dem olämpliga för automatisk numerisk tolkning.

## Föreslagen representation

Bevara grundreceptets mängd, enhet, portionsbas, skalningsläge och radidentitet. Representera exakta decimaler som decimalsträngar med definierad precision eller rationella tal internt. Skala alltid från grundvärdet. Avrunda vid uttryckligt beslutade gränser och lagra tillräcklig precision för summering.

Föreslagen kedja är exakt skalad mängd, praktisk tillagningsmängd, normaliserat inventeringsbehov, summerat behov, avdrag för verifierat lager, återstående behov och praktiskt inköp. Tillagningsregler kan påverka behovet. Inköpsavrundning sker efter summering och lageravdrag. Visa båda mängderna när de skiljer sig. Kostnad för använd mängd beräknas separat från beräknad kostnad för köpta förpackningar.

| Familj | Grundenhet | Exakta alternativ | Föreslagen presentation |
|---|---|---|---|
| Vikt | g | kg = 1 000 g | g under 1 000 g, annars kg när värdet blir lättläst. |
| Volym | ml | cl = 10 ml, dl = 100 ml, l = 1 000 ml, krm = 1 ml, tsk = 5 ml, msk = 15 ml | Små kryddmängder i krm eller tsk, vätska i dl från 100 ml, l från 1 000 ml. Behåll receptets mått när ett byte ger sämre läsbarhet. |
| Antal | st | Ingrediensspecifika enheter som klyfta kräver egen definition | Visa naturliga halvor och fjärdedelar där profilen tillåter det. |
| Förpackning | definierad försäljningsenhet | Ingen generell omräkning till g eller ml | Helt antal förpackningar efter summering. Storlek och eventuell uppskattning visas. |

Exakta omvandlingar är dimensionsbundna. En matsked är exakt tre teskedar enligt Matriks måttdefinition. Vikt per deciliter och klyftor per vitlök är uppskattningar med källa, intervall och giltighet. En uppskattning får aldrig tyst bli exakt. Saknas säkert samband behålls separata behov med en varning.

## Föreslagna profiler

- Delbara styckvaror, exempelvis lök och paprika, får preliminärt steg ½. Gurka och citron kan få ¼. Inköp sker i hela enheter om inga delar finns hemma.
- Ägg och bröd får normalt hela enheter vid praktiskt bruk. Ägg i bakning kan behöva vägas eller delas. En avrundning uppåt kräver att receptet tål ändringen.
- Viktvaror kan prövas med 5 g för små mängder, 10 g för kött och 25–50 g för större mängder. Vid bakning används grundreceptets precision tills särskilda toleranser har godkänts.
- Vätskor kan prövas med 5 ml för små mängder och 10–25 ml för större. 27 msk olja motsvarar exakt 405 ml, vilket kan visas som cirka 4 dl.
- Kryddor kräver försiktighet. Salt kan prövas med ¼ tsk och tacokrydda med ½ tsk. 1,1 tsk salt kan visas som cirka 1 tsk om toleransen godkänts. 2,3 msk kan visas som cirka 2 msk och 1 tsk. Undvik att avrunda en nödvändig mängd till noll.

Dessa trösklar är förslag för simulering. Individuella undantag och receptkontext har företräde. För små värden bör presentationen visa ett läsbart mindre mått eller en markerad uppskattning. Blandade enheter används endast när de förenklar mätningen.

## Datamodell och administration

Föreslå en versionsstyrd profil med dimension, grundenhet, tillåtna receptenheter, praktiska steg, minsta mängd och presentationsgränser. Ingrediensen refererar till profilen och kan ha dokumenterade undantag. En separat tabell för omräkningar innehåller från- och tillenhet, faktor, typ, källa och eventuell osäkerhet. Inköpsprofilen anger försäljningsenhet och strukturerad förpackningsstorlek. Bevara befintliga prisstatusar och källor.

Ingredienslistan kan visa grundenhet, profil och varningsantal. En detaljvy kan redigera undantag och visa en skrivskyddad simulering för valda portionsantal, lager och inköpsförpackningar. Gemensamma profiler minskar manuell administration. Godkännande och spårbarhet behövs för uppskattade omräkningar.

En framtida migrering bör lägga till nullable profilreferenser och versionsfält med säkra standardvärden. Befintliga rader ska fortsätta fungera utan profil. Gör ingen automatisk omklassificering av osäkra enheter. Versionsbind behov och täckning så att gamla inköp förblir tolkbara. Migrera först efter granskning av skillnader och återställningsplan.

## Strukturerade tillagningssteg

Förslag för uppgift 81 är stabila steg-ID:n med referenser till receptets ingrediensrad och antingen en andel eller en uttrycklig delmängd. En ingrediens kan förekomma i flera steg. Validera att delarna summerar till högst tillagningsmängden och markera återstående mängd. Språktexter får namngivna platshållare för dessa referenser. Äldre fri text visas oförändrad tills redaktören har granskat referenserna. Ingen automatisk textsökning eller översättning införs här.

## Exempel och acceptans

| Fall | Förväntat efter godkända regler |
|---|---|
| 1,5 lök, 0 hemma | Tillagning 1,5, inköp 2, kostnad för 1,5 och separat inköpskostnad. |
| 1,5 lök, 0,5 hemma | Återstår 1, inköp 1. |
| Två recept med 0,5 lök vardera | Summerat behov 1 och inköp 1. |
| 500 g och 0,8 kg kycklingfilé | 1,3 kg för samma ID. |
| 2 dl och 150 ml grädde, 150 ml hemma | Behov 350 ml, återstår 200 ml. |
| Fyra till nio till två till fyra portioner | Ursprunglig mängd återställs utan kumulativa fel. |
| Samma namn, olika ID | Separata rader tills identiteten uttryckligen verifierats. |
| Okänd vikt per burk | Separata familjer och synlig varning. |
| Ändrat portionsantal efter inköp | Registrerat inköp bevaras, endast nytt återstående behov beräknas. |

Automatiserade tester bör täcka dimensionskontroll, exakta gränsvärden, decimalprecision, noll och små mängder, olika profiler, alternativ, delmängder och summeringsordning. Testa också gamla historikversioner, samtidiga ändringar, återspelning av offlineåtgärder och kostnadsstatus. Kontrollera att två identiska beräkningsvägar ger samma resultat och att hela förpackningar aldrig avrundas per recept.

## Etapper

1. Besluta profiler och precisionsmodell. Bygg fristående testfall och en skrivskyddad simulering.
2. Lägg till versionsstyrd metadata och administration. Granska alla osäkra ID:n och omräkningar.
3. Kör ny och gammal beräkning sida vid sida i DEV. Jämför recept, inventering, inköp och kostnad på hela katalogen.
4. Migrera endast godkända poster. Aktivera ny logik med dokumenterad återgång och historikkompatibilitet.
5. Utred strukturerade steg separat enligt uppgift 81. Kräv redaktionell granskning av varje referens.

## Beslut för Oscar

1. Godkänn eller ändra profilernas trösklar, särskilt ägg, salt och bakning.
2. Bestäm om avrundad tillagningsmängd alltid ska styra inventeringen och hur avvikelsen ska visas.
3. Godkänn källor och toleranser för uppskattade omräkningar samt ansvarig redaktör.
4. Bestäm hur redan färdighandlade måltider ska hanteras vid portionsändring enligt uppgift 64.
5. Besluta om pris för hela förpackningar ska visas redan i första etappen.
6. Godkänn separat redaktionellt arbete för strukturerade tillagningssteg enligt uppgift 81.

Ingen ny mängdhantering bör aktiveras före dessa beslut.
