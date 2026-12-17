# Matrik: standard för recept och mängder

Denna standard gäller nya och ändrade recept, ingredienser, översättningar och mängdregler. Läs den före redaktionellt arbete och ändringar i mängdmotorn. Använd samma bedömning för människor och AI. Receptets råvarumängd är utgångspunkten; visning, skalning och inköp använder den gemensamma motorn.

## Recept och register

* Ge receptet ett tydligt namn, typ, grundportioner, aktiv och total tid, ingredienslista och ordnade steg. Skriv vad som görs, med vilken råvara, när den tillsätts och hur färdigt resultat känns igen. Skriv en kort version som går att laga efter och en utförlig version med tider, temperaturer och hållpunkter. Båda ska beskriva samma mängder och alternativ.
* Återanvänd ett befintligt ingrediens-ID när råvaran faktiskt är densamma. Skapa ett nytt för en annan produkt eller tillagning som påverkar mängd, pris eller användning. Skilj exempelvis okokt ris från färdigkokt ris. Registrera svenskt och spanskt namn, naturlig enhet, profil och inköpsuppgifter. Kontrollera dubbletter och alternativ innan publicering.
* Välj mått som går att mäta i köket. Kött och potatis passar i g eller kg, mjölk och grädde ofta i dl, små kryddmängder i krm eller tsk. Vitlök anges i klyftor, bröd i stycken eller skivor när det är relevant. 1 msk = 15 ml, 1 tsk = 5 ml, 1 krm = 1 ml, 1 dl = 100 ml. Vikt och volym är olika dimensioner.
* Hushållsspecifika råvaror hör till behörigt hushåll. Publicera inte privata namn eller anteckningar i det globala registret. Äldre privata poster utan känt ägarskap bevaras tills ägarskapet är klarlagt.

## Precision och skalning

Behåll grundvärdet och skala proportionellt från grundportionerna. Den praktiska mängden väljs med ingrediensens profil, användning och mängdintervall. En avrundning måste rymmas inom både absolut och relativ tolerans. Behåll exakt värde om inget praktiskt steg passar. En positiv mängd får aldrig avrundas till noll. Fasta mängder och mängder per person ska anges med rätt skalningstyp.

| Bra | Dåligt | Varför |
|---|---|---|
| 190 g svamp när toleransen medger det | 187,5 g svamp utan behov av precision | Svamp tål små skillnader och 190 g går lättare att väga. |
| ½ tsk bakpulver när receptet kräver det | Avrunda alltid till 1 tsk | Jäsmedel påverkar bakverkets struktur; granska små mängder noga. |
| 1 ägg och vid behov del av uppvispat ägg | 0 ägg efter avrundning | Hela ägg är praktiska när toleransen tillåter; känslig smet kräver precision. |
| 2 msk + 1 tsk olja när 35 ml behövs | 0,035 l olja | Köksmåttet går att använda direkt. |
| Salt efter smak, med kontroll hemma | Hitta på 1 g salt när källan saknar mängd | Avsmakning är legitim och ska inte bli ett exakt inköpsbehov. |

Matlagning tillåter ofta grövre steg för stekfett, grönsaker och stora viktmängder. Bakning, jäsmedel och känsliga kryddor kräver snävare regler. Ange användningsundantag när samma råvara fungerar olika i deg och stekpanna. Hela stycken kan behöva avrundas uppåt; delbara lökar, citroner och skivor får använda lämpliga delar. Dela ägg genom att vispa och mäta när det behövs. Smaka av salt, chili och andra känsliga kryddor.

Kontrollera även 1, 3, 6, 8, 12 och större portionstal. Ugnsyta, stekomgångar och tillagningstid skalar inte automatiskt med råvarorna. Ange omgångar och kontrollpunkter. Fasta tider och temperaturer är inte ingrediensmängder.

## Förpackningar och omräkning

Använd vikt eller volym i receptet när innehållet är känt. En burk, påse eller ett paket är ingen universell mängd. Registrera produkt, marknad, nettovikt, eventuell avrunnen vikt, källa och referensens räckvidd. Tomater kan anges i nettovikt; bönor som ska hällas av anges i avrunna gram. En burk kokosmjölk kan vara 250 eller 400 ml. Bevara ett okänt äldre mått som en granskningsfråga tills storleken är känd.

Dokumentera ingrediens, från och till, faktor, källa, om värdet är exakt eller uppskattat, osäkerhet och godkännande. Granska källan innan faktorn aktiveras. Omräkning inom samma måttfamilj är exakt; gram till dl kräver råvaruspecifik densitet. Risets dokumenterade volymreferens gäller angiven sort. Tacokryddans påsreferens och tacosåsens burkreferens i M007 är uppskattningar. Baconets svenska referens är 140 g; välj faktisk produktstorlek när den är känd. Se [källor och beslut](granskning-mangder-omgang3-2026-12-17/FORPACKNINGAR.md).

## Instruktioner och språk

Använd strukturerade referenser till ingrediensens praktiska mängd: hel mängd, andel, delmängd eller återstod. Delar får inte tillsammans överstiga totalen. Fasta mängder ska vara uttryckligen fasta. Vid ändrad text måste referenser granskas på nytt; källfingeravtrycket hindrar gamla referenser från att appliceras på ny text. Behåll kvalitativa fördelningar när exakt förhållande saknas. Exempel: M060 använder drygt hälften av grädden till gratängen och resten till såsen. 3 dl och 2 dl kan provas innan ett exakt beslut fattas. För D013 kan 0,5 dl och 0,25 dl socker provsmakas; lika delar ändrar såsens sötma.

Svenska och spanska ska använda samma mängder, val och instruktioner. Kontrollera båda korta och långa texterna, decimaltecken och enhetsord. Exempel: 1 msk motsvarar 1 cucharada sopera och 1 tsk 1 cucharadita. Översätt råvaran efter betydelse och marknad. Granska ny text och nya ingrediensnamn i översättningsregistren; en befintlig översättning kan sluta matcha när källtexten ändras.

## Lager, inköp och pris

Summera praktiska mängder per stabilt ingrediens-ID och kompatibel enhetsfamilj. Använd endast godkända omräkningar mellan familjer. Dra av inventerat och redan inköpt i basenheter före köpavrundning. Exempel: 210 g behövs, 100 g finns hemma, ett paket på 125 g täcker återstående 110 g. Överskott läggs inte automatiskt i lager. Beräkna pris på rätt mängd och prisbas; saknat pris eller faktor ska synas som en lucka. Alternativ har eget ID, mängd, enhet, skalning och vid behov tillagningsanpassning. Räkna bara valt alternativ. Efter smak och stekfett kan markeras kontrollera hemma.

## Granskning och publicering

1. Kontrollera register, naturlig enhet, profil, källa, alternativ och båda språken. Granska full och kort text mot ingredienslistan.
2. Kör receptkontrollen i administrationen och vid kataloggranskning: `npm run quality:check -- /absolut/katalog.json`. En export kan innehålla ett `catalog`-objekt. Ange vid behov en separat konfigurationsfil som andra argument. Rapporten är JSON; fel ger exitkod 1. Hantera privata exporter enligt utvecklingsmiljön.
3. Rätta fel före sparande. Varningar kräver redaktionell bedömning och kan vara rimliga, exempelvis okänd äldre förpackning eller en kvalitativ fördelning. Dokumentera beslut och källa i granskningsunderlaget. Ett undantag i kontrollens indata har kod, ingrediens-ID när relevant och en motivering på minst tio tecken; det ändrar bara varningens status. Ett strukturellt fel kan inte undantas.
4. Granska praktiska mängder vid flera portionstal, lageravdrag, köpstorlek och kostnad. Kontrollera att båda språkversionerna visar samma mängd. Kontrollen kan flagga risker men kan inte avgöra smak, alla fria textpåståenden eller produktens verkliga innehåll. Publicera först efter genomgång.

## Ändra standarden

Vid ett nytt principbeslut: dokumentera skäl och exempel här, uppdatera register och regler i `data/culinary-quantity.json` och vid behov mängdprofilerna, uppdatera kontrollen i `shared/recipe-quality.js` och lägg till regressioner i `test/`. Kontrollera kompatibilitet med sparade konfigurationsversioner och provkör representativa portionstal, språk, lager och inköp. Granska konsekvenser för befintlig katalog innan regler aktiveras. Administrativa regler versionshanteras; ändra inte historiska kvitton.

## Underlag

Beslut och motiv kommer från [omgång 1](granskning-mangder-2026-12-17/ARKITEKTUR.md), [omgång 2](granskning-mangder-omgang2-2026-12-17/ARKITEKTUR.md) och [omgång 3](granskning-mangder-omgang3-2026-12-17/ARKITEKTUR.md). Historiska register och receptgranskningar ligger kvar i respektive granskningsmapp. Motorn finns i `shared/quantity-engine.js`, köksreglerna i `shared/culinary-quantity.js`, instruktionsreferenserna i `shared/instruction-quantities.js` och inköpslogiken i `shared/shopping-list.js`.
