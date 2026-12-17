# Slutgranskning av katalogvarningarna

Utgångspunkt var kanonisk DEV på `886d84c`. Underlaget är de 22 posterna i
`docs/granskning-varningar-2026-12-17.md`.

## Salt

M010, M015, M022, M023, M031, M032, M037, M041, M044, M045, M046,
M058 och M059 använder ¾ tsk för fyra portioner. Vid nio portioner blir
1,6875 tsk 1¾ tsk, en ökning med cirka 3,7 %. Uppåtgränsen är 5 % för
vanligt salt vid ordinär matlagning. Konservering, saltlag, jäsning och
brödbakning använder fortsatt den striktare rollen. Individuella inställningar
bevaras vid uppgradering.

## Förpackningar

| Recept | Behandling |
| --- | --- |
| M006 | 1 200 g för två kit. Referensen är 600 g med 400 g deg och 200 g sås per kit. |
| M031 | 460 g avrunna kidneybönor. Referensen är 380 g netto och 230 g avrunnet. |
| M045 | 460 g avrunna kikärter. Referenserna 380/230 g och 400/240 g stöds. |
| M043 | 800 g pommes i receptet, 900 g i dokumenterad Felix-påse. |
| M035 | Ursprungstexten anger 400 g konserv inklusive spad. Cirka 1 dl av spadet sparas till såsen per 400 g konserv. Referensburken har 567 g netto och 340 g avrunnet. Priset avser avrunnen vikt. |

Förpackningarna lagras i `data/culinary-quantity.json` med källor och
produktidentitet. Prisomräkning kräver att prisets produktlänk matchar
referensen. Alternativa storlekar kan väljas separat vid inköp.

## Tacokrydda och språk

M007 hade en hel påse med helavrundning i den publicerade råkatalogen.
Den äldre korrigeringen i katalogprojektionen gav 28 g men lämnade rådata
oförändrade. Den källskyddade granskningsplanen korrigerar nu själva raden
och återappliceras vid import och DEV-publicering. 28 g till 500 g färs
ger 7 g till 125 g. M056 använder 8,4 g utifrån den dokumenterade
uppskattningen 8,4 g per matsked. Kostnaden beräknas efter vald produkt,
även för 532 g storpack. Den korta och utförliga spanska M007-texten
följer den offentliga svenska instruktionen. Instruktionernas fingeravtryck
har uppdaterats tillsammans med översättningen.

Regressionerna omfattar 1–100 portioner för salt och relationen mellan
färs och krydda, känsligt salt, förpackningsbaser, priser, språk och
upprepad import. Katalogkontrollen körs även mot den faktiskt publicerade
DEV-katalogen före leverans.

## Produktionsberedskap

Produktionskontrollen identifierade aktiv och ren produktionskatalog på
`cf947ff9036f10f95bb44279f8884837517f582b`. Revisionen är en förfader till
DEV. Skillnaden omfattar migration 007 för receptpreferenser och 008 för
mängdprofiler. Den första lägger till en JSONB-kolumn med standardvärde
och typvillkor, den andra skapar en versionshistoriktabell. Befintliga
recept och hushållsplaner skrivs inte om av dessa SQL-filer. Utökad risk
ska hanteras med en ny komplett backup före ett eventuellt kodbyte.
Driftsättning och automatisk återställning av produktionsdata har inte körts.

## Verifieringsresultat och kvarstående produktionshinder

Den autentiserade DEV-routen svarade 200 med 76 recept och 189
ingrediensalternativ. Katalogkontrollen gav 0 varningar och 0 konfigurationsfel.
En ny granskad import gav 0 ändringar och 0 varningar. För M007 kontrollerades
1–100 portioner mot den faktiskt avrundade färsmängden. Största relativa
förhållandeavvikelsen var 6,25 %. Salt vid nio portioner visas som 1¾ tsk.

Full Linux/PostgreSQL-testning, backuptester, bygge och installation av
runtime-beroenden godkändes i slutverifieringen för den rena HEAD.
Produktionskontrollen visade friska backupmål hos Drive och Dropbox,
lokal rollbackpunkt och tillräckligt diskutrymme. Den exakta privata
kompatibilitetsbedömningen för migrationerna saknas fortfarande.

En skrivskyddad jämförelse mot produktionskatalogen gav 35
granskningsändringar vid simulering i minnet. Den korrigerade projektionen
gav 0 varningar. Produktionskatalogen är privat och kodartefakten innehåller
den inte. DEV-publiceringsvägen tillämpar granskningsplanen endast i DEV.
Före ett godkänt produktionsbyte behövs därför en separat granskad och
säker katalogpublicering med bevarade bilder, priser och privata uppgifter.
Ingen sådan publicering eller produktionssättning har utförts.
