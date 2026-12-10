# Tekniskt granskningsunderlag – uppgift 72, första etappen

## Verifierad utgångspunkt

- Utvecklingskatalog: `/home/oscar/projects/matrik` (alias `/home/oscar/projects/matrika`). Ren arbetskopia på `a57b27f` före arbetet.
- Produktion: aktiv användartjänst `matrik.service`, processens arbetskatalog `/home/oscar/projects/matrik-production`, Git-revision `680217e075e65c09cfa34f229a3639e3c2fdca26`, inga ocommittade filer. `680217e` är förfader till utvecklingsgrenen.
- `git fetch origin --prune` kördes. Den rapporterade utvecklingsrevisionen var fortfarande grenens HEAD; `origin/main` låg inte före den. Befintliga 48 testfiler behölls.
- Android: `adb devices` visade ingen ansluten enhet.

## Genomförd isolering

`deploy/development.compose.yml` kör PostgreSQL 17 och Mailpit med beständiga volymer. Publicerade portar är endast bundna till `127.0.0.1`: databas 55434, SMTP 1026, Mailpit 8026. API och Vite använder 4184 respektive 5184. Privata filer ligger under `~/.matrik-development` med separat databas `matrik_dev`, separat approll och genererade hemligheter. Starten rensar inkommande Matrik- och Google-variabler och injicerar bara utvecklingsvärden. Produktionsfilen `.env` används inte.

Två syntetiska konton, två hushåll, fyra medlemskap, ett testomdöme och en exempelplan finns i utvecklingsdatabasen. Testkontonas lösenord skrivs endast i en privat lokal fil. Setup kördes flera gånger med oförändrat antal konton och hushåll. Stop/start behöll dessa data. Reset med fel argument nekades; `--plans` återställde två planer och återskapade exempelplanen men behöll konton och katalog.

`test:full` skapade en unik databas för körningen och tog bort den efteråt. Testerna använder separata privata filer. På denna Linuxdator kördes native Node 22 mot PostgreSQL; Windowsvägen med Node 22 i Docker finns i skriptet men har inte körts på Windows.

## Katalog

Källan på denna dator var enbart produktionens **publicerade** katalog. Importen skapade 76 recept, 190 ingredienser, 294 bildreferenser och 218 unika originalfiler i den privata utvecklingskatalogen. Den första lokala kopian tog omkring 598 MB. Nästa import rapporterade 0 nya bildfiler och 218 återanvända filer. Ett prov med katalogfil men saknade bilder avbröts; SHA-256 för den tidigare fungerande katalogfilen var identisk före och efter felet.

Manifestversion 1 innehåller källtyp, tid, antal, kataloghash och hash för varje unik bild. Nya kataloger förbereds i separat katalog och byts först efter validering. Prisbasen följer den importerade katalogen; lokala prisöverlagringar och bildfokus ligger utanför den och bevaras. En ändrad lokal katalogfil upptäcks med manifestets hash och stoppar import.

HTTP-källan använder befintligt `/api/catalog` och `/api/recipes/:id/images/:variantId` med villkorliga ETag-förfrågningar. Den kräver en tillfällig autentiserad lässession; ingen sådan session har använts eller sparats i denna etapp. En faktisk uppdatering från `https://matrik.se` har därför inte verifierats. Avbruten hämtning bevarar tidigare katalog men återupptagning av redan nedladdade nya bilder är ännu inte implementerad.

Råa Sheet-rader och formler, tryckprofiler, kortbeskärningar och icke publicerade Drive-original saknas i den publicerade API-katalogen. Komplett redaktionellt export-/importflöde återstår.

## Praktiska prov

| Kontroll | Resultat |
| --- | --- |
| `npm run test:full` på Linux/PostgreSQL | 192 godkända, 0 hoppade över |
| `npm run build` | Godkänt; befintlig Vite-varning för stor JS-bunt |
| Lokal frontend `/` | HTTP 200 på `127.0.0.1:5184` |
| Lokal `/api/status` via Vite | HTTP 200, e-postregistrering till lokal fångare aktiv |
| Syntetiskt administratörskonto | Inloggning HTTP 200; `/api/catalog` gav 76 recept |
| Lösenordsmejl | `POST /auth/email/forgot` HTTP 200; meddelande syntes i Mailpit |
| `npm run prod:check` | Aktiv tjänst, rätt katalog, ren produktionskopia, produktionens revision ingår i utvecklingshistoriken; inga nya migreringar i denna etapp |

Ingen skärmbild behövs för denna etapp eftersom inget visuellt gränssnitt ändrats. Ingen produktionsinstallation eller Quire-status har ändrats.

## Kvarvarande arbete

Produktionsflödet har endast läsbara `prod:status` och `prod:check`. Säkert `prod:deploy` och `prod:rollback`, låsning, backup/återställningsprov, migreringsbedömning och isolerad driftsättningssimulering saknas. Kommandona för fjärranslutning från Windows är inte fastställda. Full Windowskörning, Androidtest och autentiserad fjärruppdatering av katalogen återstår. Ingen produktionssättning ingår i uppgiften.
