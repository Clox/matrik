# Matrik #77 – verifiering

Datum: 2026-12-12

Branch: `codex/matrik-shopping-hierarchy`

Utgångsrevision: `d7db6815af68760ed828c24c9dcf6a3084252035`

## Ändringar

- Planeringskostnaden visas som en kompakt expanderbar rad inne i den gemensamma panelen för inköpsflödet, direkt efter stegindikatorn. Kalenderns kostnadspanel har lämnats oförändrad.
- Samma kostnadssammanfattning, ikon och förklarande information används. Spanskan har fått hela meningar för både aktiva listor och valda måltider.
- `Alla` har fetare text utan att flytta checkboxen eller räknaren. Massmarkering, avmarkering och blandat läge använder den befintliga logiken.
- Den gröna separatorn under `Alla` finns kvar; ordinarie tunna linjen vid första varuraden är borttagen. Övriga varuseparatorer är oförändrade.
- Inköpshistorikens knapp och funktion är oförändrade.

## Miljö och visuell kontroll

- Beständig utvecklingsmiljö: `http://127.0.0.1:5184/`, databas `matrik_dev`, riktiga lokala receptkatalogen med 76 recept.
- Interaktiv kontroll gjord i `Utvecklingshem` med svenska och spanska. Planeringskostnaden öppnades och stängdes i Urval, Inventering och Inköpslista. Inköpshistoriken öppnades och stängdes; testdatan visar `Inga avslutade inköp ännu.`
- Kontrollraden testades med 0 av 14, delvis markerat (1 av 14), 14 av 14 samt återställd till 0 av 14. Inventeringens befintliga delvis markerade läge och återställning kontrollerades också.
- Visuell granskning gjord på desktop 1265 × 712 och mobil viewport 375 × 812. Mobilkontrollen använde responsiv webbläsarviewport, inte den anslutna fysiska Android-enheten.
- Kontroll av skärmbilderna bekräftar en enda grön separator mellan `Alla` och första varan. Bilderna är PNG i ursprunglig viewportupplösning.

## Tester och driftläge

- `npm run test:full` — 202/202 godkända.
- `npm run build` — godkänd. Vite visar den befintliga varningen om ett JS-chunk större än 500 kB.
- `git diff --check` och JSON-inläsning av `data/i18n/ui-es.json` — godkända.
- `npm run dev:status` bekräftade beständig utvecklingsdatabas och katalog.
- `npm run prod:status` rapporterade att tjänsten kör från `/home/oscar/projects/matrik-production` på revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`. Ingen produktionsdriftsättning gjordes.

## Skärmbilder

- `desktop-urval-kostnad-oppnad.png` — kostnadsrad öppen i Urval.
- `desktop-historik-oppnad.png` — historik öppen.
- `desktop-inkopslista-svenska.png` — inköpslista med kostnadsraden stängd och `Alla` omarkerad.
- `mobile-kostnad-oppnad.png` — mobil inköpslista med kostnadsraden öppen.
- `mobile-inkopslista-svenska.png` — mobil inköpslista med kostnadsraden stängd.
- `mobile-inkopslista-espanol.png` — mobil inköpslista på spanska med kostnadsraden öppen.
