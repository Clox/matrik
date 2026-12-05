# Androidverifiering 5 december 2026

## Miljö och skydd av data

- Verklig Android 15-telefon (CPH2449), auktoriserad via USB och ADB 35.0.2. Den installerade Matrik-PWA:n kördes som WebAPK i Chrome. Chrome DevTools anslöts till PWA-fliken via ADB-portvidarebefordran.
- Den lokala måltidsplanen säkerhetskopierades före testerna till en Git-ignorerad, användarskyddad fil. Ingen webbläsardata eller lokal lagring rensades.
- Den enda skrivande testposten var M001 på 2099-12-31, utanför den aktiva inventeringsperioden. Den togs bort efter synkronisering. Vid slutkontroll var antalet ursprungliga måltider 11, samma måltids-ID:n, inventeringsrader, avbockningar, köp, inställningar och erfarenheter som före testet. Båda lokala köerna var tomma.
- Wi-Fi och mobildata återställdes efter offlineproven. Flygplansläge ändrades inte.

## Genomfört på telefonen

| Område | Resultat |
| --- | --- |
| Kallstart med serverkontakt | Användbar kalender efter cirka 3,2 sekunder från ADB-startkommandot. |
| Kallstart utan nät | Chrome och WebAPK stoppades helt; Wi-Fi och mobildata stängdes av. Användbar kalender efter cirka 3,1 sekunder, med 11 lokalt sparade måltider och bilder. |
| Återanslutning | Serverstatus ändrades till offline efter faktisk misslyckad serverkontakt och tillbaka efter återanslutning. I ett uppmätt prov syntes offlineikonen efter 5,8 sekunder och onlineikonen efter 10,3 sekunder. Statuspopupen stängdes och en diskret notis visades. |
| Lokal lagring | Service Worker aktiv och styrande; IndexedDB innehöll plan, katalog och status. Beständig lagring var beviljad. Bildcache innehöll 154 poster vid slutkontroll. Kvot cirka 10 GiB; användning cirka 69 MiB. |
| Bilder | Kalenderbilder och en receptbild i originalstorlek öppnades offline. |
| Navigation | Växling mellan Planering, Inköp och Alla rätter gav en enda aktiv huvudfunktion och ingen växande historik i den installerade PWA:n. Den fysiska bakåtknappen stängde dagvy, helskärmsbild, synkroniseringspopup och QR-vy i relevanta prov. Kameraspåret avslutades när QR-vyn stängdes. |
| QR-kamera | Liveavläsning av ett faktiskt M040-kort gav rätt kortnummer och namn. Ingen måltid skapades automatiskt medan koden låg kvar i bild. Kameran var fortsatt aktiv. Manuell förflyttning till nästa dag och Android-bakåt kontrollerades. Ett upptäckt datumfel åtgärdades och omtestades. Fotoavläsning och ficklampa provades inte fysiskt. |
| Recept | Portionskontrollen i ett planerat recept ändrades från 4 till 5; ingrediensmängder räknades om på telefonen. Receptbilden öppnades i helskärm. |
| Inventering och inköp | Aktiva listan med 14 varor och 11 måltider öppnades online och offline. Inga verkliga avbockningar eller köp gjordes. |
| Offlineändring | En isolerad måltid lades till utan nät. Ett fel upptäcktes: `localStorage`-kön försvann efter att Chrome stoppats helt. Kön sparas nu även i IndexedDB och bekräftas först när skrivtransaktionen avslutats. Vid omprov fanns posten kvar i IndexedDB efter omstart, synkroniserades exakt en gång vid återanslutning och togs sedan bort som teststädning. |
| Delning | Androids systemdelning öppnades och Quire-förhandsvisningen granskades utan att trycka på Lägg till. Quire lade tidigare appens titel både i uppgiftstiteln och beskrivningen. Delningen skickar nu endast varuraderna som text; förhandsvisningen saknade dubbel titel. Ingen skarp Quire-uppgift skapades. |
| Kalender | Passerade bildbakgrunder visas med 80 % gråskala och 90 % kontrast; text och inköpsstatus är fortsatt läsbara. Den fysiska skärmbilden granskades och bildfiltrets beräknade CSS-värde kontrollerades. |
| Webbläsarloggar | Chrome DevTools `Runtime`, `Log`, Service Worker, Cache Storage och IndexedDB granskades. Inga konsolfel eller okontrollerade undantag fångades under slutlig sidomladdning. |

Skärmbilder från den faktiska telefonen finns endast lokalt i `.local/android-test-2026-12-05/` och versionshanteras inte.

## Automatiserat och kvarvarande praktiska prov

`npm test` körde 110 tester utan fel. `npm run build` lyckades. De automatiska testerna täcker bland annat server- och Service Worker-flöden, men ersätter inte Android-proven ovan. Ingen simulerad mobilvy räknas som telefonverifiering i denna rapport.

Följande återstod efter den första etappen: full inventering, bekräftat inköp och konfliktfall för fler offlineåtgärder. Dessa prov redovisas nedan. QR-läsning från foto, ficklampa på enhet som stöder den samt importbeteende i Quire efter faktisk inklistring är fortfarande inte praktiskt verifierade.

## Utökad offlineetapp på fysisk telefon

Den fullständiga vardagskedjan provades på samma Android-telefon i Chrome, via ADB och Chrome DevTools. För att skydda den installerade PWA:ns befintliga användardata användes en separat testorigin `127.0.0.1:4174` via `adb reverse` och en separat serverfil under Git-ignorerade `.local/offline-flow-test/`. Därför avser dessa prov den fysiska telefonens Chrome, Service Worker och IndexedDB, men inte den installerade WebAPK:ns egen origin. Ingen ursprunglig måltid, inventering eller inköpslista ändrades.

Med testservern avstängd registrerades M001 och M002, varpå måltider flyttades, kopierades, byttes och togs bort. Portioner och ingrediensval ändrades; standardportioner, receptanteckning och erfarenhet sparades. En inventering skapades för två måltider, mängder och hemmasaldo ändrades, en manuell vara och kommentar lades till och inköpslistan skapades. Ett delinköp bekräftades. Chrome tvångsstoppades och öppnades på nytt utan server; kalendern startade och samtliga 20 väntande operationer fanns kvar i IndexedDB. Inköpet slutfördes i flera omgångar och kön växte till 24 operationer. Efter återanslutning nådde servern revision 24, kön blev tom och servern innehöll två måltider, tre inköpshändelser, anteckningen och erfarenheten.

En samtidig ändring av samma receptanteckning från datorn gav en synlig konflikt på telefonen. Kön pausades med valen **Behåll min ändring** och **Använd serverns värde**. Det lokala valet skickades sedan korrekt till servern. Ett separat avbrottsprov släppte den första av två operationer igenom servern men tappade dess svar på telefonen. Efter omladdning återförsöktes samma operations-ID; servern fick exakt en ändring per operation, revisionen ökade från 26 till 28 och kön tömdes. Inventeringsvyn granskades på en ADB-skärmbild från telefonen.

Ändringarna skickades huvudsakligen genom appens gemensamma åtgärdsfunktion via Chrome DevTools på telefonen. Det visar verklig mobilkörning, lokal lagring och synkronisering, men ersätter inte manuell genomgång av varje knapp och varje formulär i WebAPK:n. Wi-Fi och mobildata återställdes efter offlineprovet. Skärmbilden och testdata finns endast i `.local/offline-flow-test/` och versionshanteras inte.

Det automatiska tilläggstestet kör samma kedja genom den gemensamma måltidslogiken och jämför det lokala slutresultatet med serverns, inklusive ett återförsök efter förlorad kvittens.

En slutkontroll fann att en råvara som var mängdvara i en rätt och kontrollvara i en annan kunde dyka upp som en extra inköpsrad efter ett slutfört massköp. Den gemensamma täckningsberäkningen rättades och ett regressionstest lades till. Samma kombination kördes därefter igen på telefonen mot en omstartad isolerad testserver med den nya koden: inventering, massmarkering och avslut gav ingen kvarvarande inköpslista; servern nådde revision 44 och telefonens kö var tom. Ett snabbt följdflöde avslöjade även en kort kapplöpning mellan serverkvittens och nästa lokalåtgärd; kvittens och köförskjutning görs nu i ett sammanhängande steg. Den installerade WebAPK:n öppnades med den slutliga byggversionen utan att skriva i användarens plan.

## QR-genvägar på installerad PWA

Efter QR-genvägarnas införande testades den installerade WebAPK:n på samma fysiska Android-telefon via ADB och Chrome DevTools. I stående läge ligger QR-knappen direkt till höger om sökfältet i **Alla rätter** och direkt till höger om kortnummerfältet i registreringen. Knapparna har SVG-ikon och tillgängliga namn. Mobilens topprad granskades i stående och liggande läge; logotyp, kugghjul och **Logga ut** ligger i samma rad. Desktopmenyns extra kugghjul är dolt enligt den separata desktopstilen.

Sökning efter `M001` och `D001` gav respektive recept. Från **Alla rätter** lästes ett verkligt maträttskort (`M039`) av med kameran och receptet öppnades direkt. Ett tillfälligt D001-testkort skapat med Matriks befintliga kortmall visades på datorskärmen; telefonkameran öppnade dess dessertrecept direkt. Androids fysiska bakåtknapp återgick från båda recepten till **Alla rätter**. Den stängde även kameravyn, och Chrome DevTools visade att kameraspåret avslutades.

Wi-Fi och mobildata stängdes av och WebAPK:n tvångsstoppades och öppnades igen. Receptlistan och QR-kameran öppnades från lokala data med aktiv Service Worker. Cache Storage innehöll 153 bildposter och lokal datacache för status, katalog och måltidsplan; Storage API rapporterade att beständig lagring var beviljad. D001 öppnades offline från en testbild vald med Androids filväljare. Detta verifierar fotoavläsning offline; en ny liveavläsning med kameran under nätavbrott genomfördes inte i detta prov. Den tillfälliga filen togs bort från telefonen efteråt.

I registreringen öppnades samma kameravy via knappen bredvid kortnumret. D001 identifierades från testbilden, och vyn visade `D001 · Kladdkaka` samt krävde fortfarande ett separat tryck på **Lägg till rätt**. Datumet flyttades manuellt en dag framåt i kameravyn utan att någon måltid skapades. Androids bakåtknapp stängde vyn och återgick till registreringen. Serverns måltidsplan hade revision 273 och 11 poster både före och efter samtliga QR-prov. Wi-Fi, mobildata och automatisk skärmrotation återställdes. Skärmbilder och testkort ligger endast lokalt i `.local/qr-shortcuts-verification/`.
