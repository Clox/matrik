# Test och verifiering

| Kontroll | Resultat |
|---|---|
| Full Linux/PostgreSQL-svit | 299 godkända, 0 fel, 0 överhoppade |
| Backuptester och policy | 27 godkända, policyn giltig |
| Produktionsbygge | Godkänt. Vite varnar för ett större kodpaket |
| Katalogkontroll | 76 recept, 190 registerposter och 13 050 mängdberäkningar |
| Instruktioner | 4 560 renderingar för svenska och spanska, kort och utförlig version |
| Webbläsare | Chrome via Playwright, 76 recept och 304 språk- och versionsvisningar |
| Layout | 1440 × 950, 1024 × 768, 768 × 1024, 390 × 844 och 320 × 700 |
| Hushåll | Privat testpost synlig i ett hushåll, dold i det andra och i den globala katalogen |
| Inköp | Delköp registrerat i isolerad DEV, kvarstående varor och inköpshistorik kontrollerade |
| Administration | Regeländring, förhandsvisning, aktivering, tidigare versioner och återställning av standard provade i isolerad DEV |

Beräkningarna omfattar 1–12, 24, 50 och 100 portioner. Kontrollen fann inga positiva mängder som blev noll och inga avvikelser över 30 procent. 62 beräkningar använder flera mått och 57 äggberäkningar använder en del av ett ägg. Dessa fall är markerade för granskning i CSV-filen. Ett fast frityrbadsintervall i D002 behålls och dess spanska enhetsangivelse rättas vid rendering.

Webbläsaren kördes mot den separata arbetskopian på `127.0.0.1:22777` med egen databas och datakatalog. Fasta navigationsfält kontrollerades vid sidans slut. Mobil och surfplatta var emulerade. Ingen fysisk Android-enhet testades.

PNG-bilderna finns i denna mapp. Desktopbilderna är 2880 × 1900, surfplattan 1536 × 2048 och mobilen 780 × 1688. Se [köttgryta](02-kottgryta.png), [tacos](04-tacos.png), [surfplatta](07-surfplatta.png), [mobil](08-mobil.png), [administration](10-simulering.png) och [inköp](11-inkopslista.png).

Den slutliga rena DEV-revisionen omfattas även av projektets `release:verify` med separat privat verifieringsunderlag. Ingen produktionssättning eller produktionsåterställning kördes.
