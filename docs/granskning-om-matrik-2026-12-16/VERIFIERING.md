# Granskning av Om Matrik

## Presentation

Introduktionen följs av de fysiska korten, funktionsöversikten, den digitala tjänsten och avslutningen. Kortens storlek, rotation och överlappning är oförändrade. Ett tunt varmt kantlager, kontaktskuggor och en diskret omgivningsskugga ligger i CSS. Bildfilerna för tryck och webbkort är oförändrade av skuggeffekten.

Kortskriptet blandar det aktuella manifestet vid sidladdning och väljer tre olika kort. Det finns ingen timer eller omval under läsning. Testet `test/card-stack.test.js` kontrollerar ett val per laddning och tre unika kort. Den automatiska publiceringskopplingen är kvar.

Kalendern är beskuren för desktop och mobil. Inköpslistan har en separat språkversion och en länk till större bild. Inventeringsbilderna finns i granskningsmappen. En inert mall i kortavsnittet förbereder plats för en framtida miljöbild utan att visa en platshållare.

## Bild- och receptkontroll

De publicerade demobilderna i utvecklingskopian visar syntetisk UI-data. Matbilderna i demot kommer från det AI-genererade bildarket i `scripts/demo-assets/maltider-ai.webp`. Inga ursprungliga receptfotografier används i dessa skärmbilder. Ingrediensikonerna är Twemoji med CC BY 4.0 och befintlig attribution finns i sidfoten.

I produktionskatalogen är M007 och M039 aktiva. M005, M006, M010, M014, M022, M025 och M031 är utkast. Demoplanen använder generiska maträttsnamn för presentationen och återger inga receptinstruktioner. Utkasten behöver redaktionell granskning innan deras faktiska recept publiceras. De valda demobilderna ska inte användas som bevis för receptens godkännande.

Originalfotografiernas rättigheter kunde inte styrkas. Google-kontrollen stoppades av ett utgånget eller återkallat token. Denna begränsning gäller även underlaget för de fysiska kortens befintliga bilder. Säkerställ rättigheterna innan en extern release. Ingen produktionskonfiguration ändrades.

## Visuell kontroll

Svenska och spanska sidor granskades i Chrome på 1440 × 1000 och 390 × 844 CSS-pixlar, med dubbla enhetspixlar. Båda språken hade tre kort och ingen horisontell överströmning. Helbilder och kortdetaljer finns här. Kalender och inköpslista använder samma syntetiska sjudagarsperiod.

## Android och utloggning

På den anslutna Android-enheten låg det tomma synkstatusområdet ovanpå utloggningsknappen. Webbläsarens träfftest visade att området tog emot trycket. CSS ändrades så att det tomma området inte fångar tryck och den aktiva synkstatusen placeras bort från mobilens kontroller. Efter ändringen träffade ett fysiskt ADB-tryck knappen och inloggningssidan visades. Serverns utloggningsanrop gav också HTTP 200 vid det separata webbläsarprovet. Inga väntande ändringar raderades.

## Paketstorlek och tester

En ren byggning av ursprunglig HEAD jämfördes med arbetskopian. Huvudpaketet ökade från 964 380 till 966 933 byte, 2 553 byte. Med gzip ökade det från 287 627 till 288 240 byte, 613 byte. Vite varnade för 500 kB redan i baslinjen. Varningen är alltså befintlig och storleksökningen är liten. Demobilderna ligger utanför JavaScript och laddas vid behov.

Hela Linux/PostgreSQL-sviten passerade med 263 tester. Alla 27 backuptester passerade. Produktionsbygget lyckades med den befintliga storleksvarningen. `git diff --check` passerade. Ingen produktionssättning eller push utfördes.
