# Verifiering

Kataloggranskningen omfattar 76 recept, 190 ingredienser och 13 065 beräkningar vid 1–12, 24, 50 och 100 portioner. 4 560 språk- och versionsrenderingar kontrollerades. Två lagerbladsvärden ger över 30 % avvikelse vid tre portioner. De beror på hela blad vid en liten grundmängd.

`npm run test:full` kördes med isolerad utvecklingsdatabas och gav 292 godkända tester utan hoppade tester. `npm test` utan databas gav 275 godkända och 17 överhoppade integrationstester. Slutverifiering med `npm run release:verify -- --target FULL_SHA` körs på ren slutrevision efter dokumentationscommitten.

Chrome användes mot isolerad DEV på 127.0.0.1:46098 med katalogkopia. Alla 76 bilder laddades och renderades. Svenska och spanska samt kort och utförlig text provades för representativa recept. Bilderna visar desktop 1440 × 950, surfplatta 768 × 1024 och mobil 390 × 844. Skärmbilderna är PNG i dubbel pixeltäthet. Den automatiserade kontrollen gav inga sidfel. Layouten kontrollerades även vid 1024 × 768 och 320 × 700 utan horisontellt överflöde.

Bilderna visar [receptlista](01-receptlista.png), [M001](02-kottgryta.png), [M002](03-pepparsas.png), [tacos](04-tacos.png), [bakning](05-bakning.png), [kryddor](06-kryddor.png), [surfplatta](07-surfplatta.png), [mobil](08-mobil.png), [spanska](09-spanska.png) [simulering](10-simulering.png) och [inköpslista](11-inkopslista.png).

Katalograpporten verifierar matematik och textreferenser. Den kan inte avgöra smak eller om en kvalitativ fördelning motsvarar ett visst antal gram. Se [MANUELLA-BESLUT.md](MANUELLA-BESLUT.md). I ett isolerat syntetiskt hushåll provades receptval, portionsändring, två måltider, delmängd i inventeringen, inköpsbekräftelse och historik. Efter inköpet ändrades en måltid till sex portioner och historiken jämfördes före och efter. Den bevarades. Fysisk Android testades inte i denna omgång.
