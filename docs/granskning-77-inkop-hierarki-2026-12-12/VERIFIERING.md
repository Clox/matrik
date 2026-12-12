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

## Produktionsdriftsättning 2026-12-12

- Före driftsättning: `origin` hämtades på nytt. Produktionsrevisionen `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139` var ren, rätt tjänst/katalog verifierades och målrevisionen `fb306f5ed5c16dfd59a776909ce0c334895100e9` var pushad och härstammade från produktion. Inga migreringsfiler hade tillkommit. Inga senare relevanta ändringar på remote gick förlorade.
- Standardflödet passerade `npm run test:full` och `npm run build`, skapade den fullständiga lokala backupen `/home/oscar/.local/share/matrik-production-backups/2026-12-12T10-28-20-663Z` och verifierade den med hashkontroll samt isolerad PostgreSQL-återställning. Backupen innehåller redaktionellt underlag och databasfingerprints.
- Den särskilda skyddade deploy-snapshoten klarade Drive- och Dropbox-flödena: Restic-kontroll, full återställning, filhashar och databasfingerprints verifierades mot isolerad PostgreSQL. `.matrik-deployment-hold` finns kvar på snapshoten. Det temporära `matrik-restore-test`-containret stoppades efter kontrollerna.
- Efter bytet är `matrik.service` aktiv i `/home/oscar/projects/matrik-production` på exakt `fb306f5ed5c16dfd59a776909ce0c334895100e9`; arbetskopian är ren. `npm run prod:check` passerade. Deployflödet verifierade `/` och `/api/status`, konfigurerat API samt `SELECT 1`. Journalposten anger `from=f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`, `to=fb306f5ed5c16dfd59a776909ce0c334895100e9`, backupvägen ovan och `migrations=[]`.
- En ny fingerprintjämförelse av `household_plans` mot förebackupen gav identiskt resultat. Därmed är inventeringens aktiva tillstånd, inköpslistan och historiken oförändrade. Backupens aggregerade räknare är 24 måltider och 16 historikposter.
- Produktionsvyn granskades i fysisk Android Chrome vid 1240 × 2772: kostnaden stängd/öppen, historiken stängd/öppen och inventeringen i befintligt blandat läge (`25 av 39`). Den gröna separatorn är den enda linjen efter `Alla`. Kontrollen var skrivskyddad.
- Produktionsspecifik desktopbild kunde inte tas: Codex browser-anslutningen nekades av lokal nätverkspolicy. Desktopbilderna ovan är från den före driftsättning godkända granskningen av samma kodversion. Produktionskontrollen gjordes på fysisk Android.

## Produktionsbilder

- `mobile-production-inventering.png` — Inköp i produktion, kostnad och historik stängda, `Alla` delvis markerad och en enda grön separator.
- `mobile-production-kostnad-oppnad.png` — expanderad Planeringskostnad i produktion.
- `mobile-production-historik-oppnad.png` — Inköpshistorik öppen i produktion.

## Skärmbilder

- `desktop-urval-kostnad-oppnad.png` — kostnadsrad öppen i Urval.
- `desktop-historik-oppnad.png` — historik öppen.
- `desktop-inkopslista-svenska.png` — inköpslista med kostnadsraden stängd och `Alla` omarkerad.
- `mobile-kostnad-oppnad.png` — mobil inköpslista med kostnadsraden öppen.
- `mobile-inkopslista-svenska.png` — mobil inköpslista med kostnadsraden stängd.
- `mobile-inkopslista-espanol.png` — mobil inköpslista på spanska med kostnadsraden öppen.
