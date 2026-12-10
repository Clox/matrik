# Matrik #74 – historisk migrering och förberedelse för automatisk drift

## Utgångsläge och avgränsning

Arbetet utförs i `/home/oscar/projects/matrik` på utvecklingsgrenen
`codex/matrik-backup-infrastructure`. Vid start körde `matrik.service` från
`/home/oscar/projects/matrik-production` på revision `c9269b7`; den katalogen
var ren. Den aktiva tjänstens backupenheter och timers har inte installerats om.
Aktuell journal pekar på
`/home/oscar/.local/share/matrik-production-backups/2026-12-10T11-11-31-258Z`.
Denna lokala rollbackpunkt behålls på exakt samma plats. Inga lokala källor,
produktionsdata, Teleleta-repositorier eller Quire-statusar har ändrats.
Inget `forget`, `prune` eller annan verklig extern gallring körs.

## Metod

De 24 granskade produktionspunkterna läses från
`../granskning-74-backup-2026-12-10/RADERINGSKANDIDATER.md` och migreras med
`migrate-historical-backups.py`. Varje källa valideras mot sitt eget manifest.
Restic får enskilda publicerade filer, en byteidentisk kopia av
`source-manifest.json`, databasdump och eventuella redaktionella original.
Snapshotet får ursprunglig backuptid (sekundprecision) och klass
`operational` eller `editorial`; exakt millisekundtid och ursprungsmanifestets
SHA-256 finns i offsite-manifestet. Varje punkt verifieras med Restic-kontroll,
full återläsning från Drive, SHA-256 för alla filer samt återställning av
PostgreSQL-dumpen i en nätverksisolerad container med antal och
fingeravtryck. Den äldre databasschemavarianten jämförs mot tabellerna i sitt
ursprungsmanifest. Senare tillagda tabeller krävs bara för nyare backupper.

Historiska punkter märks `historical`; den bevarade första driftsättningspunkten
märks dessutom `deployment`. Båda taggarna skyddas i retentionplanen.
Torrkörning av verkligt repository är tillåten; verklig gallring kräver ett
separat driftbeslut. Tidiga historiska punkter som först saknade en kopia av
ursprungsmanifestet kompletteras med nya fullständiga snapshots. Deras gamla
snapshot-ID kvarstår tills separat gallring godkänns.

De två källarkiven extraheras till en privat temporär katalog så att Restic kan
deduplicera individuella filer. Krypterat arkivmanifest bevarar filhash,
storlek, ursprunglig mtime, mode, uid/gid, namn och pax-metadata; även arkivets
SHA-256 och eventuell separat checksummefil bevaras. En enskild extern
snapshot återställs och samtliga filer och relevanta metadata verifieras.
Arkivcontainern i `.tgz`/`.zst` kan inte garanteras byteidentisk efter
filbaserad migrering; det är dess logiska innehåll som återställs. Ursprungliga
arkiv raderas inte.

Gamla `.local` backas upp som en egen historisk, filbaserad Restic-punkt och
återställs fullständigt. Den innehåller historiska autentiseringsfiler;
hemligheter visas inte i loggar, chatten eller Git. Privata temporära kataloger
städas efter körning; övergivna externa temporära kataloger tas bort under
projektets gemensamma lås vid nästa körning. Den framtida lokala runnern har
en 24-timmarsgräns för `.incomplete-*` medan äldre produktionsenheter saknar
det nya låset.

## Källöverlapp och lokal kapacitet

Föregående jämförelse visade 4 597 byteidentiska filer mellan de två
källarkiven, 80 filer (7 466 465 byte) endast i det äldre och 83 filer
(51 231 726 byte) endast i D-arkivet. Två filer skiljer sig i båda. Av 4 681
filer i D-arkivets `.local` är 4 680 byteidentiska med utvecklingskopians
`.local`; en historisk tokenfil skiljer sig, och utvecklingskopian har sju
extra filer (255 563 byte). Därför måste båda arkiven och `.local` bevaras
tills deras respektive externa punkter har verifierats.

De 31 föreslagna lokala sökvägarna (24 äldre produktionspunkter, två
D-backupper, första driftsättningspunkten, två arkiv, checksummefil och gamla
`.local`) upptar sammanlagt 56 772 124 672 allokerade byte. Inga hårdlänkade
filer identifierades mellan kandidaterna. Utan `.local` är den möjliga
frigörelsen ungefär 45,2 GB. Det är en framtida möjlighet, inte utrymme som
frigjorts under denna uppgift.

## Säkerhet och andra kopian

Matrik-repositoryt på Google Drive är separat och krypterat med ett eget
Restic-lösenord. Rclone använder den befintliga Drive-OAuth-klienten; samma
konto/klient används även av Teleleta, men inte samma repository eller
retention. Matrik Recovery Kit med lösenord och återauktorisering finns enligt
Oscars bekräftelse även i Bitwarden och har öppnats från annan enhet. Denna
migrering ändrar inte nycklar eller Teleletas konfiguration.

Oscar uppgav 266,9 GB använt av 2,1 TB i befintlig Dropbox: cirka 1,8 TB
ledigt. Rekommendationen är ett separat krypterat Matrik-Restic-repository via
rclone direkt mot Dropbox för senaste operativa produktionsdata, komplett
redaktionellt original och en skyddad driftsättningspunkt. Använd separat
lösenord och Dropbox-återauktorisering i Bitwarden. Ingen lokalt synkroniserad
Dropbox-katalog ska användas. Någon ny abonnemangskostnad väntas inte inom den
befintliga kvoten, men det faktiska abonnemangspriset är inte kontrollerat.
Dropbox-kopian har **inte** skapats i denna uppgift; den presenteras för beslut
innan implementation.

## Förberedd aktivering

`backup-automatic.py` kan senare ersätta enbart `ExecStart` i befintliga
Matrik-backupenheter. Den använder befintlig lokal backup och därefter
`backup-offsite.py`, med en 0600-väntelista för en enda misslyckad uppladdning.
Den punkten återförsöks före nästa nya lokala backup. Lokal runner och extern
backup delar projektlås. `MATRIK_DEPLOY_OFFSITE_REQUIRED=1` är en separat
opt-in för skyddad extern kontroll före `prod:deploy`/`prod:rollback` ändrar kod.
Den är inte satt i produktion. Fortsatt journalrefererad lokal rollback,
kalenderretention 14/8/12/2 per klass, lokalt kapacitetstak, automatisk
återställningskontroll och aviseringar beskrivs i `../backupinfrastruktur.md`.
Aktivering kräver separat produktionsbeslut, systemd-ändring och verifierad
privat konfiguration. Kör `prod:status` och `prod:check`, kontrollera exakt
produktionsrevision och systemd-enheternas arbetskatalog innan någon enhet
ändras. Migrerad historik behåller `historical` tills dess
särskilda bevarande har bestämts.

## Genomförd migrering och verifiering

De 24 äldre produktionspunkterna, båda D-migrationsbackupperna och den
bevarade första driftsättningspunkten har nu individuella externa snapshots.
Samtliga 27 har ursprunglig backuptid och klass; en kontroll av repositoryts
snapshotlista gav **0 saknade punkter, 0 saknade `historical`-taggar och 0
avvikande UTC-tider**. För varje punkt har Restic-integritet, full återläsning,
filhash och återställning av PostgreSQL-dump med databasavtryck godkänts.
Ursprungsmanifestet har bevarats byteidentiskt. Fullständiga ID och lokala
sökvägar står i `../granskning-74-backup-2026-12-10/RADERINGSKANDIDATER.md`.
Nio tidiga snapshots som saknade ursprungsmanifest ersattes med kompletta
versioner. De äldre versionerna ligger fortfarande kvar och skyddas av
`historical`; deras framtida gallring kräver separat beslut.

`pre-etapper-2026-12-05.tgz` migrerades filvis till snapshot
`a598ae96e26b64d437a20599c1b4ab4f47f7af57c16a893d360e62a79921342b`.
Det innehåller 4 679 filer och 534 kataloger, 11 538 150 985 okomprimerade
filbyte. Originalarkivets SHA-256 är
`1049e646dd3f862c6932cd6ccfbf6837f940edc32898fe9b03f3e09465a6fc34`.
Full återläsning och jämförelse av innehåll och metadata godkändes.

`legacy-source.tar.zst` migrerades filvis till snapshot
`9e940ab0a3b7b2a85f15abe9b581df4af044375af1d3bc4a47b16246d019e81d`.
Det innehåller 4 682 filer och 527 kataloger, 11 582 000 657
okomprimerade filbyte. Originalarkivets SHA-256 är
`8297e666f7525dbd73c874b67bd3a74d7ca6f0ee80adf3b95ef1295f12d33a9f`.
Den externa punkten innehåller även checksummefilens innehåll. Full
återläsning och jämförelse av innehåll och metadata godkändes.

Gamla `/home/oscar/projects/matrik/.local` finns i snapshot
`0b6f87ea99d50432878bff64e1e16cf37e92fb4bb6ab29f714f81847662b757c`.
Restic check och full extern återläsning av dess 4 688 filer, sammanlagt
11 582 255 834 byte, godkändes mot filhash, mode och mtime. Källan ändrades
inte under migreringen. Inga temporära återläsningskataloger ligger kvar.
Innehållet omfattar historiska autentiseringsdata; möjlig lokal radering
förutsätter även ett beslut om deras bevarande eller rotation.

## Uppmätt extern förbrukning och retention

`rclone size` gav 627 972 461 byte efter de 27 katalogpunkterna, inklusive
tidigare pilotpunkter. Efter det första källarkivet var repositoryt
6 961 427 208 byte, en ökning på 6 333 454 747 byte. Efter det andra arkivet
var det 7 005 957 101 byte, ytterligare 44 529 893 byte. Efter gamla `.local`
var det 7 006 885 672 byte, ytterligare 928 571 byte. Detta är uppmätt
repositoryförbrukning, inte summan av logiska snapshotstorlekar. Den starka
dedupliceringen följer av att arkivens och `.local`-kopians filer i stor
utsträckning är byteidentiska.

Drive rapporterade 1 278 268 400 021 byte ledigt efter migreringen. Oscars
Dropbox-uppgift är 266,9 GB använt av 2,1 TB, alltså ungefär 1,83 TB ledigt.
Dropbox-kvoten och separat rclone-anslutning ska kontrolleras igen vid en
eventuell andra repositorieimplementation. Den befintliga kvoten bör räcka
för en separat kopia av aktuella kritiska data, men faktisk tillväxt och
abonnemangsvillkor behöver bekräftas då.

En läsbar `retention-plan` på det verkliga repositoryt slutfördes utan
gallring. Den visar 14 dagliga, 8 veckovisa, 12 månatliga och 2 årliga
punkter per operativ/redaktionell klass och behåller `historical` och
`deployment` uttryckligen. Alla migrerade katalogpunkter skyddas; de båda
arkiven och gamla `.local` har ingen operativ/redaktionell tagg och berörs
inte av dessa två klassfilter. Innan automatisk drift aktiveras behöver ett
särskilt beslut fattas om hur de nio ersatta snapshots och annan historik
ska bevaras eller gallras. Ingen `retention-apply`, `forget` utan `--dry-run`
eller `prune` har körts.

## Kvarstående beslut

1. Godkänn eller avvisa ett separat, krypterat Dropbox-repository för aktuella
   oersättliga produktionsdata och redaktionella original. Det använder
   rclone direkt, separat Restic-lösenord och ett andra recovery kit i
   Bitwarden, utan lokal Dropbox-synkronisering. Ingen ny betaltjänst föreslås.
2. Bestäm bevarandeperiod för `historical`, de nio ersatta snapshots och
   första driftsättningspunkten. Skyddet får inte tas bort av vanlig retention.
3. Granska den exakta lokala raderingslistan och ge separat uttryckligt
   godkännande innan något tas bort. Nuvarande journalrefererade rollbackpunkt
   och senaste operativa punkt ska ligga kvar.
4. Besluta om produktionsövergången separat efter `prod:status`, `prod:check`
   och kontroll av tjänstens arbetskatalog/revision. Ingen aktiv timer eller
   produktionsbackup har ändrats under detta arbete.
