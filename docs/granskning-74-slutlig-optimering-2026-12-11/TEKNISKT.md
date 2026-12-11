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

## Verifiering efter produktionssättning

Utvecklingsrevision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139` sattes i
produktion med projektets `prod:deploy`-flöde utan databasmigrering.
Produktionskatalogen är `/home/oscar/projects/matrik-production` och tjänsten
kör samma revision med ren arbetskopia. Driftsättningen skapade en ny aktuell
journalrefererad rollbackpunkt:
`/home/oscar/.local/share/matrik-production-backups/2026-12-11T07-59-50-049Z`.
Den tidigare journalpunkten `2026-12-10T19-12-45-041Z` finns också kvar.
Den nya kompletta punkten överfördes till Drive med ordinarie snapshot
`5e6edda330475607511d2c3a3b04d567ccc73d88be05aa6966a208a46892d959`
och skyddad `deployment`-snapshot
`745c41ca6ba451254c22d38ad1e595992f65ce6cf08ff25a0989a6e8125b54d5`.
Dropbox-ID är `bb7b0b0d821cbbb538b097d71e07154d35af7bbeb77ebd53cf0b9d44139a9592`
respektive `26852417e5543bd551d8bba6d1285ab6da82ef14d65412726946e7213c696433`.
Snapshoten och taggarna lästes tillbaka från båda repositoryn.

Alla åtta backuptimrar är aktiva. Produktionens `/api/status` svarade 200.
Den beständiga utvecklingsmiljön svarade 200 på både frontend och API; dess
redan körande process använder revision `de5c35650639de9d5d0478fa385bd8e1a596a99f`
och katalogen har 76 recept. Retentionstimern kl. 09:00 misslyckades en gång
eftersom driftsättningen höll det gemensamma låset. Efter driftsättningen
visade en torrkörning exakt två ordinära postaktiverade kandidater:
`2026-12-10T20-03-25-306Z` och `2026-12-10T19-24-14-101Z`.
Den ordinarie tjänsten kördes om och avlägsnade endast dessa två. Journalens
två rollbackpunkter lämnades kvar. Monitorstatusen visade därefter inga
aktiva problem. Lokal backupförbrukning var 3 075 854 336 byte. En ny
`print:deck`-export i produktionsarbetskopians privata `.local/print` kördes
klart med 76 recept, 152 PNG-filer, manifest och checklista; sex varningar
rapporterades. Valideringskatalogen upptog 1 163 689 984 byte och togs bort
efter kontroll eftersom den skapades enbart för detta prov. Den gamla
utvecklingskatalogen återskapades inte. Efter provet var 99 523 063 808 byte
ledigt på systemdisken.
