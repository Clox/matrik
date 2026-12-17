# Kalenderns placering

## Orsak och åtgärd

Vid 820 px bredd rapporterade den visuella viewporten 820 px, medan sidans layoutyta var 805 px på grund av reserverat utrymme för rullningslisten. Kalendern placerades delvis i det reserverade utrymmet. Placeringen använder nu skärningen mellan den visuella viewporten och dokumentets layoutyta. Kalendern uppdaterar läget när dokumentytan ändras. Vid låg höjd används en kompaktare kalender. Ännu mindre fönster kan rulla kalenderns innehåll.

## Prov

`npm run test:date-viewport` kördes i Chromium mot en separat lokal DEV-instans. Provet omfattade 18 storlekar från 320 × 260 till 1920 × 1080, inklusive 799, 800, 819, 820 och 821 px bredd. Datumfältet placerades även vid vart och ett av fönstrets fyra hörn. Provet kontrollerade kalenderns gränser, intern överrullning och att knappar och menyer gick att träffa.

Planeringens datumfält provades vid samtliga storlekar. Kostnadsintervallets båda fält, flytt, kopiering och inköpskalender provades vid 320, 768, 820, 1024 och 1440 px. Flytt och kopiering använde syntetiska måltider.

[Surfplatta, 820 px](01-surfplatta-820.png) visar den korrigerade placeringen i planeringen. Bilden är tagen med pixeltäthet 2.
