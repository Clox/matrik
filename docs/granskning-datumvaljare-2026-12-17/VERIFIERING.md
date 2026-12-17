# Datumfält och kalendrar

## Inventering

Alla sex användningsställen för datumfält finns i `src/MealCalendar.jsx`. De omfattar flytt och kopiering av måltid, redigering av datum och portioner, planeringskostnadens två intervallgränser samt dagsvyns datum. De använder `DateField`. Inköpsurvalet använder `MiniCalendar` för ett intervalls slutdatum och måltidsmarkeringar. Den använder nu samma `CalendarGrid` och `CalendarNavigation` som datumfältet. Statusmarkeringar och spärrade tidigare dagar bevaras.

Sökning i `src` fann inga kvarvarande inbyggda datum-, månad-, vecka- eller tidsfält. Planeringens översiktskalender visar måltidskort och är en navigeringsvy, så den behåller sitt särskilda innehåll. Datum i historik och kontoinformation visas som text.

## Beteende

Datum lagras som ISO-datum. Svensk inmatning visas som ÅÅÅÅ-MM-DD och spansk som DD/MM/AAAA. Validering omfattar skottår och eventuella intervallgränser. Kalendern visar ISO-veckonummer, dagens datum, valt datum, hovring och tangentbordsfokus. Månad och år kan väljas direkt. Idag/Hoy väljer dagens datum när det är tillåtet.

Piltangenter flyttar mellan dagar, Home/End mellan veckans ändar och PageUp/PageDown mellan månader. Med Shift flyttas ett år. Escape stänger kalendern och återför fokus till knappen. Fokus utanför fältet stänger kalendern utan att ta tillbaka fokus. Skrivskydd och inaktivering gäller även kalenderknappen.

Kalendern placeras inom den synliga viewporten och justeras vid rullning och storleksändring. Webbläsare med Popover API använder topplagret för att undvika att föräldrar klipper kalendern. Reservvägen använder en fast positionerad portal.

## Prov

- `npm test` på basrevisionen `3f8259d` gav 308 godkända och 18 överhoppade av 326. Med datumändringarna gav samma kommando 312 godkända och 18 överhoppade av 330. De fyra nya proven gäller ISO-veckor, månadsgränser, skottår och lokalisering.
- Av de 18 var 17 databas- eller HTTP-integrationstester som kräver en isolerad PostgreSQL-miljö. Ett prov kräver sökväg till katalogen via `MATRIK_QUALITY_CATALOG`. Samma villkor gällde i föregående revision. Det vanliga kommandot saknar dessa testförutsättningar.
- `npm run test:full` kördes med en separat DEV-profil och unik testdatabas. Resultatet var 329 godkända och ett överhoppat katalogprov. Katalogprovet kördes därefter separat med den publicerade utvecklingskatalogen och passerade. Alla 330 prov har därmed körts.
- `npm run test:date-field-browser` passerade för datumval, Escape i dialog, fokus, skrivskydd och inaktivering.
- `npm run test:date-fields-app` passerade i faktisk planering, kostnadsintervall och inköpsurval. Chromium kördes med dator-, surfplatte- och mobilviewport på svenska och spanska. Proven omfattade månad och år, skottdag, manuell inmatning, ogiltigt datum, tangentbord, Idag och kalenderns gränser i viewporten.
- Med demoprovet aktiverat passerade även flytt och kopiering i planeringen. Menyn för dessa åtgärder visas ovanför den fasta datumraden när den är öppen.
- `npm run build` passerade med befintlig varning om stora JavaScript-paket.

Webbläsarproven använde en separat lokal DEV-instans och syntetiskt testkonto. Fysiska mobiler och Safari har inte verifierats.

## Bilder

[Planering på dator](01-dator.png) · [Planering på surfplatta](02-surfplatta.png) · [Planering på mobil](03-mobil.png)

Bilderna kommer från det faktiska planeringsflödet med kalendern öppen. Viewportarna var 1440 × 950, 820 × 1024 och 390 × 800 med pixeltäthet 2.
