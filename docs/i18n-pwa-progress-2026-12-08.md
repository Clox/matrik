# Språk och PWA: pågående arbete 2026-12-08

Arbetet ligger i den isolerade grenen `codex/matrik-i18n-pwa`, som utgår från godkända produktionsrevisionen `4c89be9`. Äldre arbetskatalog och ocommittade ändringar har lämnats orörda. Ingenting har driftsatts.

## Genomfört i arbetsgrenen

- Personlig språkpreferens i PostgreSQL-kontot, kontoautentiserat API och lokal kopia för snabb start. Språk kan väljas före inloggning och i Inställningar. Tidigare filbaserade `.local/preferences.json` har inte återinförts.
- Svensk och spansk UI-katalog med svensk fallback och utvecklingsvarning vid saknade texter. Många vanliga vyer är översatta, men en fullständig genomgång återstår.
- Samma recept- och ingrediens-ID används på båda språken. Spanska namn finns för 76 av 76 publicerade recept och 190 av 190 ingrediensalternativ. Sökning täcker namn på båda språk, ID och kortnummer. Inköpslistans kopiering, delning och CSV/text-export kan nu formateras på valt språk; manuella varunamn lämnas orörda.
- Gemensamt redigerbart ISO-datumfält med kalenderplockare, måndag först och lokaliserade månads- och veckodagsnamn i måltidsplanens datumdialoger.
- Manuell PWA-installationskontroll på inloggning och i Inställningar, direktprompt i webbläsare där den finns, inbyggd iPhone/iPad-hjälp på båda språk och automatisk rekommendation efter tredje separata besöket. Den fysiska Android-enhetens riktiga installationsprompt har öppnats och avbrutits utan att installera testappen.
- Befintlig officiell Google-symbol, e-postinloggning, kontoarkitektur och hushållsisolering är kvar.

## Verifierat

Produktionsbygget lyckas. Den fullständiga testsviten körs mot en separat PostgreSQL-testdatabas och har **169 godkända, 0 överhoppade** tester. Den tidigare produktionsbaslinjen var 166/166; den rapporterade baslinjen innan denna omgång var 167/167. Spansk inloggning har granskats vid 320 CSS-px och inloggningslänkarna har kortats för att rymmas på samma rad. Spansk hushållsvy, konto, inställningar och kalender har kontrollerats i testmiljön. Den fysiska Android-enheten har visat direktprompt och avbruten installation.

## Kvar före leverans

- **Receptinstruktionerna är ofullständiga:** av 76 fullständiga instruktioner finns bara 3 spanska översättningar; 0 av 76 korta instruktioner finns på spanska. Tillagningsanmärkningar och alternativ måste också granskas. Därför visas svensk fallback i spanskt läge. Detta hindrar driftsättning av #27.
- Resterande svenska texter i ordinarie flöden och felmeddelanden behöver inventeras och översättas, följt av språklig granskning.
- PostgreSQL-testet bekräftar två konton i samma hushåll med olika språk; verifiera även detta i gränssnittet. Offline/synk, QR, priser, mängder och export behöver praktisk granskning.
- Full visuell granskning på 320, 354, 360, 390 CSS-px, landskap och desktop för båda språk, inklusive inventering och inköp.
- Fysisk iPhone/iPad finns inte tillgänglig för praktisk kontroll av Apples installationsflöde; officiella guider och datum är dokumenterade i `docs/pwa-install-sources.md`.
- Färsk komplett produktionsbackup, verifierad återställning, slutlig testning, commit/push och driftsättning återstår. Inga Quire-statusar har ändrats.
