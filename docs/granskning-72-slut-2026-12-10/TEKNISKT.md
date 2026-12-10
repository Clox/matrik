# Tekniskt granskningsunderlag för #72

## Utgångsläge och avgränsning

Arbetet fortsatte från godkänd kodcommit `60ac13312b072b723d2e9692a2994cd903330c10` på `codex/persistent-dev-and-deploy`. Implementationen slutfördes i `4d1c366d92cd0f176b89b80eab56b6ce7667534d`. Ursprungliga 48 testfiler finns kvar; nu finns 51. Produktionens `matrik.service` kör på samma Linuxdator från `/home/oscar/projects/matrik-production` med revision `680217e075e65c09cfa34f229a3639e3c2fdca26`. Den katalogen var ren före och efter arbetet. Produktionsprocessen hade samma PID `1796377` vid slutkontrollen. Ingen produktionsåtgärd eller Quire-ändring gjordes.

## Katalog och redaktionellt underlag

| Del | Implementering | Verifiering |
| --- | --- | --- |
| Fjärrhämtning | Endast autentiserade GET-anrop mot befintliga katalog- och originalbilds-API:er, HTTPS och inga omdirigeringar. En cookie tillförs endast för en körning via processmiljön. | Isolerad loopbackkälla krävde cookie; ingen ny produktions-API. Verklig matrik.se-session saknades i denna miljö. |
| Inkrementell uppdatering | ETag mot tidigare katalog eller privat objektcache. SHA-256 av alla original, hårda länkar och ett bildindex som skrivs atomiskt efter varje färdig bild. Katalogen läses igen före byte. | Avbrutet test efter en ny bild bevarade föregående katalog. Återstart begärde 304 för redan hämtade bilder och överförde bara den saknade bilden. |
| Samtidighet och integritet | Privat lås med PID, kontroll av käll- och målmanifest, filhashar och atomiskt katalogbyte. Ofullständig stage tas bort medan färdiga original behålls i cache. | Tester för avbrott, återupptagning, korrupt fil och oförändrad tidigare katalog. |
| Komplett paket | Version 2 med `package.json`, `published/` och `editorial/`. Redaktionell del återanvänder `exportEditorial` och backupens `recipes.xlsx`/Drive-original; äldre backupmanifest får SHA-256 i paketkopian. Exporten kopierar endast tillåtna katalogfiler och bild-ID:n. | Isolerad export/importrundtur, äldre MD5-manifest, hashkontroll och avvisning av ändrat original. |

Den beständiga katalogen har 76 recept, 190 ingredienser, 294 bildreferenser och 218 unika original. Den befintliga kompletta redaktionella backupen från `2026-12-09T20-13-48-082Z` har en arbetsbok och 218 original. Den publicerade katalogen innehåller recept, ingrediensrelationer, språkfält, priser, bildvarianter och visningsfokus. Råa Sheet-flikar, formler och opublicerade Drive-original finns endast i den redaktionella exporten. Tryckprofiler och renderingskod finns i Git. Adminservern och `print:deck` använder fortsatt Google live; paketet lagrar deras kompletta indata lokalt men emulerar inte Google-API:t.

En läsbar strukturkontroll av den befintliga arbetsboken visade 9 flikar, däribland `Rätter`, `Rätt-bilder` och `Rätt-ingrediensalternativ`, samt 2 700 formelceller. Inga cellvärden eller formler skrevs ut eller ändrades.

Den befintliga backupen på cirka 597 MB redaktionellt innehåll exporterades inte om i full storlek under detta prov, eftersom endast cirka 2,2 GB var ledigt på filsystemet. En ny paketexport och import samtidigt skulle skapa flera ytterligare stora kopior. Isolerad paketverifiering gjordes med små kontrollerade data; den verkliga redaktionella källans filantal och arbetsbok kontrollerades läsbart.

## Produktionsflöde

`scripts/production-flow.js` innehåller beslutsordningen och används av både verklig och simulerad adapter i `scripts/production-action.js`. Produktionsvägen kräver exakt 40-teckens mål-SHA, `--confirm`, en separat engångsvariabel `MATRIK_PRODUCTION_ACTION`, ren utvecklings- och produktionsarbetskopia, rätt aktiv systemd-tjänst/processkatalog, att produktionens revision ingår i målet och att målet finns på origin. Ett privat kataloglås avvisar parallella körningar. Verkliga kommandon har inte körts.

Före kodbyte körs full Linux/PostgreSQL-testning och bygge. Befintlig `matrik-editorial-backup.service` skapar en ny komplett backup; dess manifest kräver redaktionellt innehåll och 13 tabellavtryck, och `verify-backup.js` gör ett nytt återställningsprov i separat databas. Backupen markeras som skyddad från normal gallring. Nya migrationsfiler kräver en bedömning knuten till exakt från- och tillrevision samt fillista med `backwardCompatible: true`; ändrade/borttagna migrationer avvisas. Den transaktionella migreringen använder produktionsägarens separata miljöfil. Tjänsten stoppas först efter dessa kontroller, och rätt revision, aktiv tjänst, processkatalog, webb, API och databas kontrolleras efter omstart.

Vid installationsfel före omstart utan migration försöker skriptet återstarta tidigare kod. Vid fel efter omstart sker ingen automatisk rollback eftersom nya skrivningar kan ha tillkommit. `prod:rollback` kräver kontroll av offlineköer, en ny komplett backup och exakt jämförelse av tabellavtryck, arkiverade lokala filer och externa backupfiler med backupen före bytet. Skillnad eller migration stoppar kodåtergång. Databasen skrivs aldrig automatiskt över med en äldre dump.

Simuleringsläget kräver en markerad katalog under systemets temporära katalog, avvisar symboliska länkar för markör, status och logg och har inga anrop till systemd, Docker, den verkliga produktionskatalogen eller verklig backup. Testerna täcker lyckat byte, saknad migrationsbedömning, misslyckad återställningsverifiering, installationsfel med återhämtning, avvisning vid ändrade data och lyckad rollback. Ett anrop mot omarkerad katalog eller symboliskt länkad status avvisas före åtgärd. Efter simulering och hela testsviten var den verkliga produktionsrevisionen, rena arbetskopian och PID oförändrade.

## Acceptans och gränser

| Kontroll | Resultat |
| --- | --- |
| Beständig lokal miljö, katalog, konton och planer | Godkänt: `dev:status`, frontend HTTP 200, `/api/status` HTTP 200, 2/2/2 konton/hushåll/planer efter tester, 76 recept. |
| Avbruten och inkrementell kataloguppdatering | Godkänt i isolerad autentiserad HTTP-loopbacktest. |
| Komplett redaktionellt paket och integritet | Godkänt i isolerad export/importrundtur. Verklig Google-export kördes inte. |
| Produktionskontroller och simulering utan produktionspåverkan | Godkänt i testadapter; `prod:check` verifierade verklig tjänst och ren katalog läsbart. Ingen skarp deploy/rollback. |
| Fullständig testsvit | `npm run test:full`: 197/197, 0 hoppade över, 51 testfiler. |
| Produktionsbygge | `npm run build`: godkänt, befintlig Vite-varning om stor JS-chunk. |
| Android | `adb devices` gav ingen ansluten enhet. |
| Windows | Windowsdator saknades; Dockerbaserad Linux/Unix-körning från Windows är dokumenterad men inte praktiskt verifierad. |
| Livehämtning från matrik.se | Inte körd; en tillfällig autentiserad lässession fanns inte tillgänglig. |
| Skarp driftsättning | Uttryckligen inte utförd. Måste beställas separat och kontrolleras på nytt då. |

Inga gränssnitt eller visuella layouter ändrades, så granskningsmappen innehåller inga skärmbilder. Ingen ny löpande tjänst eller kostnad infördes.
