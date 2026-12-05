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

Följande återstår för praktisk kontroll med separat testdata: full inventering, bekräftat inköp, ändringar och konfliktfall för andra offlineåtgärder än måltidstillägg, QR-läsning från foto, ficklampa på enhet som stöder den samt importbeteende i Quire efter faktisk inklistring. Inga verkliga användarköp behöver ändras för dessa prov.
