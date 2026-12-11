# Matrik #74 – slutlig lokal optimering, tekniskt underlag

## Verifierade raderingar

Gamla `/home/oscar/projects/matrik/.local` var 11 596 390 400 allokerade byte.
Före borttagning återlästes hela skyddade Dropbox-snapshoten
`0789b2e3a27cbd9f5a83c2a31367d1cbbaedd5292a35e3b8e27f85e463310aa0`
isolerat: 4 688 filer, 11 582 255 834 logiska byte, och exakt jämförelse av
SHA-256, filmoder och ändringstider mot källan. Drive-snapshoten
`0b6f87ea99d50432878bff64e1e16cf37e92fb4bb6ab29f714f81847662b757c`
var tidigare fullständigt återläst; båda har `historical` och `legacy-local`.
Källinventeringens SHA-256 var
`ac6b73b871052ce58ed30836315ab3116c6802942bb166b6735f85a36205cc05`.
Inga aktiva processreferenser hittades. Kvitto:
`LEGACY-LOCAL-RESULTAT.json`. Ledigt utrymme ökade från 82 590 924 800 till
94 175 150 080 byte, en mätt skillnad på 11 584 225 280 byte.

De fem uttryckligen godkända äldre backupkatalogerna raderades med
`radera-fem-godkanda.py`. Skriptet har en hårdkodad lista, kontrollerar
lokala filhashar och manifest, aktuellt journalinlägg, aktiva referenser,
faktiska externa snapshot och deras skyddstaggar och metadata samt
fullständiga återställningsbevis från båda leverantörerna. För de tre äldre
skyddade driftsättningssnapshoten saknas det senare tillagda byteidentiska
`source-manifest.json`; deras metadata jämfördes i stället mot källans
databasavtryck och räknare. Samtliga fem återlästes helt, filhashkontrollerades
och PostgreSQL-verifierades isolerat från **både Drive och Dropbox**.
`RESTORE-RESULTAT.json` innehåller fullständiga ID-par; kvittot med exakta
sökvägar, manifesthashar och storlekar finns i `FEM-BACKUP-RESULTAT.json`.
Det lokala allokerade innehållet var 5 544 353 792 byte; ledigt utrymme ökade
från 93 853 573 120 till 99 398 082 560 byte, alltså 5 544 509 440 byte.
Små avvikelser mellan allokerad storlek och skillnad i ledigt utrymme beror på
samtidig systemaktivitet och filsystemmetadata.

Aktuell journalrefererad rollbackpunkt
`/home/oscar/.local/share/matrik-production-backups/2026-12-10T19-12-45-041Z`
bevarades under rensningen. Äldre journalinlägg och externa `deployment`- och
`historical`-snapshot ändrades inte. Den tomma överordnade katalogen
`bevarade-forsta-driftsattningen` lämnades kvar eftersom den inte ingick i den
godkända sökvägslistan.

## Säkerhet och retention

Gamla `.local` innehöll privata äldre OAuth- och sessionsfiler. Deras värden
har inte skrivits i Git eller denna rapport. Ingen återkallelse eller rotation
har gjorts; kontroll av eventuell fortsatt giltighet bör göras separat innan
historiska kopior av hemligheter gallras externt. Aktiv utvecklingsmiljö
använder `~/.matrik-development`; aktiv produktion använder en separat
arbetskopia och privat token. Ny kortexport får skapa en ny `.local/print`.

Automatisk lokal retention håller nu alltid journalens senaste punkt och
kräver för äldre postaktiverade deploypunkter minst sju dygn efter ersättande
driftsättning, en nyare komplett backup som återställningsverifierats hos
båda leverantörerna, bevarade externa `deployment`-snapshot och en färsk
privat granskning av incidenter, migrationer och offlineköer. Saknas en
granskning bevaras punkten och monitorstatus visar blockeringsorsaken.
Föraktiverade äldre punkter berörs inte. Extern retention eller prune har
inte körts inom denna optimering.

Efter rensningen upptog produktionsbackupkatalogen 3 684 216 832 allokerade
byte. Största kvarvarande kompletta punkt var cirka 1,23 GB; därför sänktes
det privata taket från 30 till 12 GiB. Normal kapacitetskontroll bevarar
minst 5 GiB fritt. Ett verkligt test av `backup-hydrate-deployment.py` hämtade
den första skyddade driftsättningspunkten från Dropbox till en privat isolerad
katalog och klarade fil- och PostgreSQL-verifiering. Endast den nyskapade
testkatalogen rensades därefter.

## Externa kontroller och tester

Drive klarade `restic check --read-data` efter historisk migrering. Dropbox
klarade `restic check` efter migreringen, med de tidigare kända 64 extra
icke-kritiska objekten; ingen prune gjordes. Den påbörjade fullständiga
Dropbox-läsningen avbröts av processavbrott och skapade ett stale Restic-lås;
låset togs bort efter kontroll att ingen Restic-process körde. Alla fem
berörda punkter hade redan genomgått fullständig återläsning från Dropbox.

`npm run test:full`: 199 godkända, 0 överhoppade, 0 fel.
`npm run build`: godkänt.
Relevanta Python-tester: 12 godkända, 0 fel.

Separata förslag för två äldre arbetskopior finns i `ALDRE-ARBETSKOPIOR.md`.
Ingen av dem raderades.
