# PROD-release av kontodialog, releaseflöde och backupolicy

## Resultat

Den godkända releasegrenen `codex/matrik-development` driftsattes via `npm run prod:deploy` från PROD-revision `4375973a8d2fc3a3a6c5c7306bd08dd3fc94bbad` till `cf947ff9036f10f95bb44279f8884837517f582b` den 15 december 2026. Driftsättningen lyckades, hälsokontrollen passerade och inga databasmigrationer kördes.

Releaseomfånget granskades före verifiering: 9 commits och 28 ändrade filer. Ändringarna motsvarar de godkända förbättringarna: Kontouppgifter-dialogen, riskklassning och regressionstester, den auktoritativa backupolicyn samt paritets- och utvecklingsflödet. Inga pausade utvecklingsgrenar eller pågående säkerhetshärdningar ingick.

## Riskklassning och releaseverifiering

Riskklassningen blev **utökad risk**, eftersom releasen ändrar backup- och driftsättningsinfrastruktur, paketkonfiguration och riskgrindar. Det var en konservativ och motiverad klassning för det samlade releaseomfånget. Flödet krävde därför en ny komplett backup och verifiering av båda externa målen före kodbytet.

Den exakta releaseverifieringen för målet `cf947ff9036f10f95bb44279f8884837517f582b` godkändes:

- Full testsvit: 261 godkända, 0 underkända, 0 skippade.
- Backuptester: 27 godkända och policykontrollen godkänd.
- Produktionsbygge och runtime-installation: godkända.
- Migrationer: inga.
- Bygget behåller en Vite-varning om att huvud-JS-chunken är 964,38 kB och över riktvärdet 500 kB.

## Faktisk driftsättningstid

Journalens `totalElapsedMs` var 811 031 ms, det vill säga **13 min 31,031 s**. Det mätvärdet börjar efter den separata remote-uppdateringsfasen på 1,116 s. Journalens första tidsstämplade steg startade 18:50:10.311 UTC och den sista journalförda åtgärden avslutades 19:03:42.465 UTC, ett spann på cirka **13 min 32,154 s**.

| Fas | Uppmätt tid |
|---|---:|
| Remote-uppdatering | 1,116 s |
| Produktions-, release-, risk-, migrations-, artefakt-, diskutrymmes- och backupkontroller tillsammans | 2,848 s |
| Operatörsbekräftelse | 34,385 s |
| Komplett backupfas | 323,731 s |
| Varav lokal export enligt backupjournal | 323,496 s |
| Verifiering av backup och externa återställningar | 445,566 s |
| Installation/kodbyte | 2,282 s |
| Omstart | 0,031 s |
| Hälsokontroll | 3,299 s |
| Journalföring | 0,005 s |

Backupmålens separat mätta faser:

| Fas | Google Drive | Dropbox |
|---|---:|---:|
| Mål totalt | 191,706 s | 238,146 s |
| Kontroll av återanvändbar snapshot | 10,758 s | 7,638 s |
| Staging | 22,213 s | 16,325 s |
| Uppladdning | 20,979 s | 18,501 s |
| Repositorykontroll | 64,517 s | 44,198 s |
| Återläsning | 41,280 s | 127,115 s |
| Filverifiering | 4,773 s | 4,328 s |
| Databasåterställning och verifiering | 16,676 s | 10,054 s |

Båda målen godkände repositorykontroll, filhashar och isolerad databasåterställning. Den skyddade lokala rollbackpunkten och den nya kompletta backupen lämnades kvar.

## PROD, DEV och mergeback

- PROD:s aktiva tjänst kör nu exakt `cf947ff9036f10f95bb44279f8884837517f582b` från `/home/oscar/projects/matrik-production`; produktionsarbetskatalogen är ren.
- Standard-DEV kör samma revision från den kanoniska worktreen. Den beständiga DEV-databasen, Mailpit och katalogen med 76 recept finns kvar.
- Frontend och API gav HTTP 200 i både PROD och DEV. Releaseflödets egna hälsokontroller verifierade även tjänst och databas.
- `npm run backup:check-policy` i PROD godkände den nu aktiva auktoritativa kvoten på 30 GiB.
- Efter release kördes `npm run dev:integrate-production -- --push`. Kommandot verifierade den senaste journalposten och bekräftade att den faktiskt driftsatta revisionen redan var HEAD i den kanoniska grenen och fanns på origin (`Everything up-to-date`). Ingen extra mergecommit behövdes.
- `npm run dev:check-parity` godkände därefter PROD, lokal kanonisk branch, origin och standard-DEV.

Det finns ingen kvarvarande funktionell skillnad mellan PROD och standard-DEV. När denna rapport senare läggs till i utvecklingsgrenen är den enda extra skillnaden rapportdokumentationen; produktkod och driftsatt revision är desamma.

## Slutsats

De godkända förbättringarna är driftsatta. Den nya kompletta backupen verifierades mot Drive och Dropbox före kodbytet. Den faktiska PROD-revisionen är integrerad i och pushad med den kanoniska utvecklingsgrenen. Pausade arbeten och säkerhetshärdningar hölls utanför releasen.
