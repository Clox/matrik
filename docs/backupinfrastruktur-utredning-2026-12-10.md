# Matrik: backupinventering och beslutsunderlag, 2026-12-10

**Uppföljning samma dag:** Planen har fått en utvecklingsimplementation och en
verifierad extern pilot. Aktuellt utförande, kommandon och säkerhetsgränser
finns i [`backupinfrastruktur.md`](backupinfrastruktur.md). Avsnitten nedan
återger inventeringens ursprungliga beslutsunderlag före piloten.

## Verifierat nuläge

Läsbar inventering gjord på Linux Mint-datorn 2026-12-10. Arbetskopian
`/home/oscar/projects/matrik` är ren på `02fcfed`, lika med `origin/main` efter
`git fetch`. `c9269b7` är förfader till den revisionen. `prod:status` och
`prod:check` visar aktiv tjänst och processkatalog
`/home/oscar/projects/matrik-production`, revision `c9269b7`, utan lokala
kodändringar eller nya migrationsfiler. Systemdisken rapporterade 22 GiB ledigt
vid inventeringen (tidigare uppgift cirka 5 GiB). Utvecklingsservern kör från
`/home/oscar/projects/matrik` men en äldre kodrevision `de5c356` enligt
`dev:status`; dess databas ligger separat på port 55434. Ingen backup, gallring,
uppladdning eller återställning mot produktionen utfördes under utredningen.

| Sökväg | Uppmätt storlek (`du -sh`) | Innehåll och bedömning |
| --- | ---: | --- |
| `/home/oscar/.local/share/matrik-production-backups` | 21 GiB | 26 tidsstämplade körningar 7–10 december: 18 operativa och 8 redaktionella, plus en separat bevarad första driftsättningsbackup. 10,950 GB vanliga, 8,632 GB redaktionella utan senaste skyddade, 1,233 GB senaste skyddade och 1,233 GB bevarad första driftsättning, mätt som filbyte. Operativa körningar innehåller `pg_dump -Fc` (~48–68 kB), `files.tar.gz` (~608 MB), manifest och eventuella externa konfigurationsfiler. Redaktionella innehåller dessutom arbetsbok och 218 Drive-original (~597 MB). Endast fyra av 26 komprimerade filarkiv har exakt samma SHA-256; små skillnader kan ändå blockera effektiv Restic-deduplicering av hela gzip-filer. |
| `/home/oscar/projects/matrik-backups/pre-etapper-2026-12-05.tgz` | 11 GiB; 11 220 627 563 byte | Tar/gzip av den äldre Matrik-källan, inklusive kod, privata `credentials/` och `.local` med bilder och arbetsmaterial. Filförteckningen kunde läsas fullständigt (5 213 poster), men byteinnehållet har inte hashjämförts med migrationsarkivet. Bevara tills detta är gjort. |
| `/home/oscar/.local/share/matrik-migration-backup-2026-12-07` | 13 GiB | `legacy-source.tar.zst` 11 274 310 192 byte, en SHA-256-fil och två `d-complete` på 1 233 001 060 respektive 1 233 001 024 byte. Filförteckningen kunde läsas fullständigt (5 209 poster). Migrationsprotokollet dokumenterar fullständig hash-, zstd- och extraktionskontroll för källarkivet och återställningsprov av D-backupen. D-backupernas databasavtryck och radantal är lika, men dump, filarkiv och `recipes.xlsx` har olika SHA-256; bevara båda tills skillnaden utretts. |
| `/home/oscar/projects/matrik/.local` | 11 GiB | Gammal källmiljö, **inte** aktiv produktionsdatakatalog. Störst: `tarot-implementation` 3,6 GiB, `print` 2,0 GiB, `card-review-v1` 1,1 GiB, `image-cache` 628 MiB, `photo-zoom-57` 363 MiB, `tarot-composition-final` 372 MiB. Innehåller även `meal-plan.json`, sessioner och token från före bytet samt lokalt redaktionellt och bildrelaterat arbetsmaterial. Äldre `.local` dokumenteras som oförändrad efter källbackupen i produktionsbytesprotokollet; det gör den till en sannolik dubblett av `legacy-source.tar.zst`, men alla filer har inte jämförts i denna inventering. |

De två äldre källarkivens filnamn överlappar starkt efter att prefixet
`matrik/` tagits bort från `pre-etapper`: 5 121 gemensamma poster, 92 endast i
`pre-etapper` (främst kod, `credentials/` och ett äldre `.local`-läge) och 88
endast i `legacy-source` (främst senare Androidprov, lokala arbetsfiler och
planbackuper). Likadana filnamn bevisar inte byteidentiskt innehåll; båda
arkiven måste därför bevaras tills innehållshashar eller återställningsprover
visar vad som verkligen är unikt.

Produktionskatalogens databas, publicerade katalog, hemligheter, användarkonton,
hushåll, planering, prisändringar och lokala filer är oersättliga tills en
verifierad extern återställningspunkt finns. Även offlineköer på enheter kan
innehålla ännu ej synkade ändringar och ingår inte i serverbackupen. Redaktionell
Sheet-arbetsbok och Drive-original har Google som aktuell källa, men fullständig
export behövs för oberoende återställning om Google-data eller behörighet går
förlorad. Koden, statiska tillgångar, migrationsfiler, tryckprofiler och
renderingsskript kan hämtas från GitHub på verifierad revision. Publicerad
katalog kan inte antas återskapas från `matrik.se`: webbplatsen är en tjänst,
inte ett komplett och garanterat versionsarkiv. `~/.matrik-development` är
utvecklingsdata och behöver inte produktionens historik. De stora äldre
layout-, bild- och tryckkatalogerna under `.local` ser huvudsakligen ut som
arbetsresultat och cache, men vissa original eller granskade varianter kan vara
unika; separat filinventering och jämförelse med Google Drive och
`legacy-source.tar.zst` krävs före rensning.

## Nuvarande skydd och brister

`scripts/backup-instance.js` tar en konsistent `pg_dump -Fc`, skapar ett nytt
`files.tar.gz`, exporterar redaktionell katalog vid behov, skriver SHA-256 i
manifestet och låter `verify-backup.js` återställa dumpen i en tillfällig
PostgreSQL-databas samt jämföra antal och tabellavtryck. Det är en värdefull
grind och ska återanvändas. Daglig `matrik-backup.timer` och veckovis
`matrik-editorial-backup.timer` är aktiva. `backup-retention.js` håller de
senaste **30 operativa körningarna** och **8 redaktionella körningarna**, inte
30 dagar/8 veckor. Upprepade manuella körningar kan därför tränga undan äldre
datum. Dessutom sker gallring genom att manifestfält finns, utan ny kontroll av
varje kvarvarande backups återställbarhet. En skyddad backup har markören
`.matrik-deployment-hold` och hoppas över. Den senaste skyddade är
`2026-12-10T11-11-31-258Z`; första driftsättningen ligger separat under
`bevarade-forsta-driftsattningen/2026-12-09T10-05-59-669Z`.
Produktionsjournalens senaste post (`.local/production-actions.jsonl` i
produktionskopian) pekar uttryckligen på den skyddade backupen från 10 december
för driftsättningen `680217e` → `c9269b7`. Den får inte flyttas eller raderas
med nuvarande `prod:rollback`.

`prod:deploy` beställer befintlig komplett redaktionell backup, verifierar den
igen och markerar den skyddad. `prod:rollback` beställer en ny backup och
jämför databasavtryck och arkiverade filer mot backupen före bytet; den får
inte använda en försvunnen lokal sökväg. Någon automatisk koppling mellan dessa
lokala sökvägar och ett externt arkiv finns ännu inte. Nuvarande backupskript
saknar gemensamt lås för manuell körning, förhandskontroll av ledigt utrymme,
explicit utrymmestak, atomisk publicering och garanterad städning av avbruten
destination. Ett fel före gallring lämnar potentiellt ofullständiga stora filer.

## Föreslagen målarkitektur

1. Behåll `backup-instance.js` och `verify-backup.js` som produktionsgrind under
   övergången. Lägg ett gemensamt lås runt båda timers och manuella körningar,
   kontrollera ledigt utrymme före dump/export, bygg i privat tillfällig katalog,
   städa avbrutna försök och publicera endast efter verifiering. Skydda alltid
   senaste fungerande lokala kopia och alla aktiva driftsättningsmarkörer.
2. Skapa ett **separat Matrik-Restic-repository** i befintliga Google Drive via
   rclone, exempelvis `Backups/Matrik/restic`, utan lokal Drive-synkmapp. Dela
   principer och verktyg med Teleleta men använd separat lösenord, repository,
   status och retention. Den befintliga `teleleta-drive` rapporterar en 2 TB
   kvot med cirka 1,285 TB ledigt. Den använder `drive.file` och kan vara
   begränsad till filer skapade av just dess OAuth-app; Matrik ska få verifierad
   egen åtkomst och återauktorisering. Ingen ny betaltjänst behövs om kvot och
   befintligt abonnemang räcker; faktisk abonnemangskostnad har inte hämtats.
   En aktuell komplett punkt är cirka 1,23 GB lokalt. Filbaserad Restic bör
   initialt kräva ungefär en sådan baslinje plus förändrade block, index och
   krypteringspåslag; exakt storlek över 14/8/12/2 perioder kan inte beräknas
   från fyra dagars historik. De äldre redan komprimerade arkiven kan däremot
   kräva tiotals GB vid första överföringen. Pilotens faktiska `restic stats`
   och rclone-kvot ska styra det slutliga beslutet.
3. I första etappen: lägg verifierade befintliga backupkataloger direkt i
   Restic, utan ytterligare lokala kopior. Det säkrar historiken externt men
   varje `files.tar.gz` kan ge svag deduplicering. Kör ett pilotprov med ett
   fåtal snapshot och mät faktisk storlek innan dimensionering.
4. I nästa etapp: gör Restic-underlaget filbaserat för publicerade bilder,
   katalog, hemligheter och redaktionella original, plus en konsistent
   `pg_dump -Fc`. Stora oförändrade filer dedupliceras då som filer. Behåll
   manifestets hash, databasavtryck och restore-test, och skapa en kompatibel
   lokal komplett backup inför driftsättning tills `prod:deploy`/
   `prod:rollback` uttryckligen kan använda ett verifierat Restic-snapshot.
   Låt inte en extern uppladdning ändra produktionens kod eller databas.
5. Föreslagen extern periodretention: 14 dagliga, 8 veckovisa, 12 månatliga,
   2 årliga **per backupklass**. Operativ och redaktionell serie ska väljas
   separat så att dagliga körningar inte tränger undan redaktionella veckor.
   Driftsättningsbackup får separat skydd tills motsvarande rollbackfönster
   stängts och journalen ompekats; migrationsbaslinje bevaras tills ny
   återställningsväg provats och Oscar beslutat om den. `forget`/`prune` körs
   först efter lyckat snapshot och kontroll, med egen spärr för skyddade ID:n.
6. Lokalt mål: en aktuell operativ och en aktuell komplett redaktionell backup,
   plus tillfälligt skyddad driftsättningsbackup när den behövs. Ett mjukt tak
   kring 3 GiB för ordinarie lokal historik och minst 5 GiB ledigt före stor
   export är rimliga startvärden, konfigurerbara efter mätning. Om taket inte
   kan hållas utan att ta bort enda fungerande eller skyddad kopia ska jobbet
   larma och stoppa, inte radera. Misslyckad extern uppladdning får inte skapa
   ytterligare historik i en obunden lokal kö.

Ett Matrik-återställningskit måste innehålla Restic-lösenord, repository-adress,
rclone-konfigurationens klient-ID eller instruktion för nyauktorisering med
samma klient, och en läsbar körbok. Spara det i lösenordshanterare eller
krypterat offline-medium utanför datorn och prova det från annan enhet.
Restic-kryptering skyddar innehållet på Drive; en andra oberoende kopia på
annan leverantör eller offline-disk behövs för viktig produktionsbaslinje.
Det är ännu en plan, inte en verifierad andra kopia.

## Föreslagen migrering och frigöring

1. Klassificera exakt innehåll i båda 11 GB-källarkiven och gamla `.local` med
   fullständiga filistor och relevanta hashvärden. Bind gamla planens revision
   335 och dess hash till migrationsprotokollet. Kontrollera även skyddad
   backup och senaste driftsättningsjournal innan någon gallring.
2. Etablera separat Matrik-repository och återställningskit. Prova init,
   uppladdning, `restic check --read-data` och `restic restore` till isolerad
   privat katalog med verklig Matrik-backup. Verifiera manifestets kontrollsummor,
   dekryptering och `pg_restore` i isolerad databas. Mät överförda byte och
   ledig Drive-kvot på nytt. Prova sedan en andra oberoende kopia av kritisk
   baslinje.
3. Ladda äldre migrationskällor och utvalda historiska produktionspunkter med
   tydliga etiketter. Kontrollera att varje arkiv går att läsa från Drive utan
   lokal synk. Ingen lokal radering utifrån enbart `restic snapshots`.
4. Efter separat godkännande: behåll lokalt minst senaste fungerande operativa
   backup, senaste kompletta redaktionella och alla av `prod:rollback` ännu
   refererade eller markerade backupper. Övriga tidsstämplade
   produktionsbackuper i katalogen upptar upp till cirka **19,0 GB** i filbyte
   om endast tre punkter behålls; detta är en övre gräns, inte ett nu godkänt
   raderingsurval. De två D-backuperna är tillsammans **2 466 002 084 byte**;
   den ena kan eventuellt frigöras efter jämförelse, men de representerar
   migrationsläget och bör först bevaras externt. `legacy-source.tar.zst` kan
   frigöra **11 274 310 192 byte** lokalt efter verifierad extern kopia,
   andra kopia och klarlagd rollback. `pre-etapper-2026-12-05.tgz` kan frigöra
   **11 220 627 563 byte** efter att dess eventuellt unika innehåll bevarats.
   Gamla `.local` kan potentiellt ge ytterligare upp till cirka 11 GiB, men
   ingen del föreslås raderas före filjämförelsen. Summan av konkreta arkiv-
   och backupkandidater är högst cirka **43–44 GB**; realistiskt initialt mål
   är **18–30 GB**, beroende på pilotens resultat och vilka rollbackpunkter
   som måste finnas lokalt. Detta är inte ledigt utrymme idag.
5. Aktivera ny kalenderretention och larm först efter upprepade prov med
   produktionens aktuella filstruktur. Uppdatera då `AGENTS.md`,
   `docs/utvecklingsmiljo.md` och `docs/drift-omgang-d.md` med beslutad
   process och skarpa återställningskommandon.

## Automatisk kontroll och larm

Varje körning: SHA-256/manifest, temporär `pg_restore`, databasavtryck,
Restic-snapshot-ID och `restic check`; markera framgång först när extern kopia
kan listas och kontrolleras. Regelbundet: `restic check --read-data` och
provåterställning av ett **valt** snapshot till isolerad katalog/databas,
utan nedladdning av hela historiken. Jämför antal och innehållsavtryck med
manifestet samt publicerade och redaktionella filhashar. Larma vid 48 timmar
utan lyckad operativ backup, försenad veckovis redaktionell backup, misslyckad
gallring, växande lokalt utrymme, saknat oberoende återställningskit eller
disknivå under tröskel. En extern statusmarkör kan övervakas även om datorn
är avstängd, enligt Teleletas mönster. Övervakningen får aldrig skriva en
framgångsmarkör efter misslyckat backup- eller återställningsprov.

## Beslutsgräns

Denna fil dokumenterar den ursprungliga inventeringen och förslaget. Sedan
dess har ett separat Matrik-Restic-repository skapats och en återställd pilot
verifierats; se `backupinfrastruktur.md` och granskningsmappen för aktuella
resultat. Produktionsbackupens konfiguration, timers, retention och skyddade
markörer är oförändrade. Inga befintliga arkiv har raderats. Ändring av aktiv
backup och radering kräver Oscars separata godkännande efter ett exakt urval.
