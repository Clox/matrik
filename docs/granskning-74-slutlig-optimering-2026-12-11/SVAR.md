# Matrik #74 – slutlig lokal optimering

## Resultat

Den gamla projektkatalogen `.local` och de fem särskilt godkända äldre
backupkatalogerna raderades efter fullständiga, isolerade återställningsprov.
De två tidigare automatiska lokala backupkopiorna gallrades därefter av den
ordinarie retentionstjänsten, sedan en torrkörning visat exakt dessa två.
Ingen extern historik eller Dropbox-prune har gallrats. Quire har inte ändrats.

| Raderat objekt | Allokerat före radering |
| --- | ---: |
| `/home/oscar/projects/matrik/.local` | 11 596 390 400 byte |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-10T11-11-31-258Z` | 1 234 227 200 byte |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-10T18-59-35-227Z` | 1 233 637 376 byte |
| `/home/oscar/.local/share/matrik-production-backups/bevarade-forsta-driftsattningen/2026-12-09T10-05-59-669Z` | 1 234 386 944 byte |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T23-00-46-149Z` | 608 468 992 byte |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-10T17-39-02-724Z` | 1 233 633 280 byte |

För `.local` matchade 4 688 av 4 688 återlästa Dropbox-filer källans
SHA-256, rättigheter och ändringstider. Drive-kopian var tidigare fullständigt
återläst. De fem backupkatalogerna återlästes helt från **både** Drive och
Dropbox med filhashkontroll och isolerad PostgreSQL-verifiering. Fullständiga
snapshot-ID:n, manifesthashar och kontrollkvitton finns i
`LEGACY-LOCAL-RESULTAT.json`, `FEM-BACKUP-RESULTAT.json` och
`RESTORE-RESULTAT.json` i denna mapp. Båda externa målen visar fortfarande
43 `historical`-snapshot vardera, inklusive den gamla `.local`.

Den kontrollerade borttagningen av dessa sex objekt ökade ledigt utrymme med
11 584 225 280 respektive 5 544 509 440 byte, tillsammans **17 128 734 720
byte** (cirka 17,13 GB). Därefter tog den ordinarie lokala retentionen bort
`/home/oscar/.local/share/matrik-production-backups/2026-12-10T20-03-25-306Z`
och `/home/oscar/.local/share/matrik-production-backups/2026-12-10T19-24-14-101Z`,
som upptog ytterligare cirka 1,84 GB allokerat. Deras verifierade externa
snapshot finns kvar. Vid kontrollen efter retention upptog den lokala
backupkatalogen **3 075 854 336 byte** och disken hade efter avslutat
kortexportprov **99 523 063 808 byte** ledigt. Löpande drift kan påverka
diskmätningen.

## Drift och skydd

Produktionsrevisionen är `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`.
`prod:status` och `prod:check` bekräftade samma revision i ren
produktionsarbetskopia och aktiv tjänst. `https://matrik.se/api/status`
svarade 200. Driftsättningen gjorde inga databasmigreringar. Den aktuella
journalrefererade rollbackpunkten är
`/home/oscar/.local/share/matrik-production-backups/2026-12-11T07-59-50-049Z`;
även den tidigare `2026-12-10T19-12-45-041Z` finns kvar. Den nya kompletta
backupen och skyddade driftsättningskopian finns med verifierade snapshot-ID:n
hos båda leverantörerna; se `TEKNISKT.md`.

Alla åtta backuptimrar är aktiva. Den lokala retentionstimern misslyckades
en gång när driftsättningen höll det gemensamma låset, men lyckades efter
omkörning. Torrkörningen pekade endast ut de två vanliga postaktiverade
punkterna ovan. Statusfilen anger inga blockerade driftsättningspunkter och
monitorn rapporterar inga aktiva problem. Äldre journalförda
driftsättningspunkter kan i framtiden frigöras först efter sju dygn från
ersättande driftsättning, en nyare komplett backup verifierad hos båda
leverantörerna och färsk privat granskning av incidenter, migrationer och
offlineköer. Den aktuella journalpunkten skyddas alltid. Det privata lokala
backuptaket är nu **12 GiB** och minst **5 GiB** ledigt krävs före stora körningar.

`npm run test:full` gav **199 godkända, 0 överhoppade, 0 fel**;
produktionsbygget och 12 relevanta Python-tester lyckades. Den beständiga
utvecklingsmiljön svarar 200 på frontend och API och har 76 recept. Dess
redan körande process använder revision `de5c35650639de9d5d0478fa385bd8e1a596a99f`;
denna kontroll innebar ingen omstart. En ny `print:deck`-export från
produktionsarbetskopian slutfördes med 76 recept, 152 PNG-kort, manifest och
checklista samt sex varningar. Den nyskapade valideringskatalogen på
1 163 689 984 byte städades efter kontrollen. Den gamla borttagna `.local`
återskapades inte; provet använde produktionsarbetskopians privata katalog.
Detaljer finns i `TEKNISKT.md`.

## Kvarvarande arbete

De två äldre arbetskopiorna på
`/home/oscar/.codex/worktrees/matrik-households-d/matrik` och
`/home/oscar/projects/matrik-i18n-pwa` har inte raderats. De kräver separat
granskning och godkännande; se `ALDRE-ARBETSKOPIOR.md`. Äldre autentiseringsfiler
finns i skyddad historik och har varken exponerats, återkallats eller roterats.
En fullständig `restic check --read-data` av Dropbox avbröts tidigare av
processavbrott; metadata och index kontrollerades därefter, och alla fem
berörda punkter återlästes helt och verifierades isolerat från Dropbox.
Nästa ordinarie integritetskontroll bör få genomföra hela läsningen.
