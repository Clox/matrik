# Matrik: extern backup och återställning

## Status och gräns

Utvecklingsimplementation och den dubbla externa piloten gjordes 2026-12-10
på grenen `codex/matrik-backup-infrastructure`. Oscar godkände därefter
aktivering av permanent automatisk backup. Aktuell driftsstatus finns längst
ned i dokumentet. Ingen historisk lokal radering är godkänd; inga gamla
backupper får tas bort utifrån enbart ett listat Restic-snapshot.

Den privata externa destinationen är
`rclone:matrik-drive:Backups/Matrik/restic`, skild från Teleletas repository.
Restic har eget starkt lösenord. Rclone-konfigurationen är en privat kopia med
egen remote-beteckning men använder samma befintliga Google OAuth-klient och
token som Teleletas Drive-remote; repositoryinnehåll och gallring är separata.
Scope är `drive.file`. Bevara samma OAuth-klient-ID vid nyauktorisering,
annars kan filer skapade med detta scope bli osynliga för den nya klienten.

Det privata återställningskitet finns på den här datorn under
`~/.config/matrik-backup/Matrik-Recovery-Kit.txt` (0600) och har enligt Oscars
bekräftelse sparats i en separat Bitwarden Secure Note samt lästs från en
annan enhet. Kitet innehåller Restic-lösenord, repositoryadress, full
rclone-konfiguration och återauktoriseringssteg. Inga hemligheter finns i Git.
Vid ändrad OAuth-token eller klientuppgift ska Bitwarden-kopian uppdateras och
provas från en annan enhet igen. Kitet får inte enbart lagras i Restic.

## Kommandon i separat utvecklingsmiljö

Sätt följande variabler i en privat shellsession; skriv inte ut deras innehåll
i loggar:

```bash
export MATRIK_RESTIC_REPOSITORY='rclone:matrik-drive:Backups/Matrik/restic'
export MATRIK_RESTIC_PASSWORD_FILE="$HOME/.config/matrik-backup/restic-password"
export MATRIK_RCLONE_CONFIG="$HOME/.config/matrik-backup/rclone.conf"
```

Återställningskontroller startar själva en tillfällig PostgreSQL-container med
unikt namn, Docker-etikett och `--network none`. Containern har inga publicerade
portar; PostgreSQL-data ligger på en tillfällig tmpfs och inväntar
`pg_isready`. Containern tas bort efter provet.
Alla Matrik-offsitejobb delar ett icke-blockerande lås; ett överlappande jobb
avvisas och kan inte använda eller ta bort en aktiv kontrolls container.
Efter ett avbrott städar nästa backup- eller restore-testjobb endast
kvarlämnade containrar med den egna etiketten. Någon beständig
`matrik-restore-test`-container eller motsvarande miljövariabel behövs inte.
PostgreSQL-imagen är pinnad till
`postgres:17-alpine@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73`
och körs med `--pull never`; en ny driftmaskin måste hämta exakt den imagen
innan offsite-jobben aktiveras.

```bash
python3 scripts/backup-offsite.py backup --backup-dir /absolut/verifierad/backup
python3 scripts/backup-offsite.py check
python3 scripts/backup-offsite.py restore-test --snapshot SNAPSHOT-ID
python3 scripts/backup-offsite.py retention-plan
python3 scripts/backup-monitor.py
```

`backup-offsite.py` läser ett tidigare verifierat lokalt Matrik-manifest,
kontrollerar dess SHA-256, packar upp `files.tar.gz` i en tillfällig privat
katalog och skickar de enskilda filerna, den byteidentiska kopian
`source-manifest.json`, databasdumpen och redaktionella originalen till Restic.
Den temporära katalogen städas efter körningen.
Om ett snapshot redan finns med rätt backupklass, källtagg och exakt hash av
källmanifestet återanvänds det efter samma fjärråterställning och
databasprov. Annars skapas ett nytt snapshot. Restic-snapshotet återläses till
en temporär katalog; alla filhashar kontrolleras och `database.dump`
återställs i en temporär databas i den isolerade testcontainern. Den
ursprungliga backupen och produktionen ändras inte. Före tillfällig staging
krävs minst 3 GiB ledigt,
eller två gånger beräknad uppackad datamängd plus 1 GiB om det är mer.
Avbrutna körningar städar sin temporära katalog; vid nästa körning tas även
egna kvarlämnade temporära kataloger bort direkt under det gemensamma låset.

`retention-plan` är en **torrkörning** per klass (`operational` och
`editorial`) med 14 dagliga, 8 veckovisa, 12 månatliga och 2 årliga perioder.
Snapshot med taggen `deployment` eller `historical` undantas. Historiska
punkter får behålla sitt ursprungliga `createdAt` i snapshotets tid, medan
millisekunderna och källmanifestets SHA-256 finns i offsite-manifestet. Den
historiska taggen ska inte tas bort förrän separat retention för migrerad
historia har beslutats; den kan annars göra äldre punkter till omedelbara
gallringskandidater. Verklig snapshotgallring kräver det
separata kommandot `retention-apply`, en produktionsjournal och
`MATRIK_RETENTION_APPLY` satt till exakt repositoryadress. Det kommandot
kontrollerar att senaste aktiva driftsättningsbackup har ett skyddat externt
snapshot, gör en ny torrkörning, avvisar alla valda punkter med `historical`
eller `deployment` och kör Restic-kontroll före och efter. `forget` körs utan
`prune`; de 64 extra Dropbox-objekten lämnas orörda. **Kör aldrig verklig
`retention-apply` som test.** Skydd kan upphöra
först när journalens aktuella rollbackreferens inte längre pekar på backupen,
offlineköer och data har bedömts och en ny fungerande återställningspunkt är
verifierad. Gamla skyddade lokala mappar frigörs aldrig automatiskt.

`backup-local-runner.py` är den gemensamma ingången för manuell och
schemalagd lokal backup. Den använder samma projektspecifika `flock` som
`backup-offsite.py` och de historiska migreringsskripten, kontrollerar ledigt utrymme
(minst 5 GiB eller dubbla största tidigare backupen), skapar en unik
`.incomplete-*`-katalog och städar den vid fel. Vid nästa körning städas även
egna kvarlämnade ofullständiga kataloger äldre än 24 timmar efter exempelvis
strömavbrott. Övergångsgränsen skyddar den ännu aktiva äldre backupen, som
inte använder det nya låset.
`config/backup-policy.json` är den enda auktoritativa konfigurationen för
lokalkvoten. `backup-local-runner.py` validerar den fail-closed före export och
stoppar ny körning om befintliga plus beräknade backupper överskrider taket.
`npm run backup:check-policy` kontrollerar konfigurationen utan att starta en
backup. Den äldre miljövariabeln `MATRIK_BACKUP_LOCAL_CAP_GIB` ignoreras av den
nya runnern.
`backup-instance.js` publicerar
den slutliga backupmappen först efter två befintliga återställningskontroller.
`backup-retention-plan.js` visar vilka ordinarie mappar som kan
bli kandidater när extern verifiering finns; den
bevarar senaste operativa, senaste redaktionella, ofullständiga, markerade och
journalrefererade mappar.
`backup-local-retention.py` får bara gallra punkter från och med den privata
aktiveringsstämpeln i `activation.json`, aldrig de 31 tidigare historiska
raderingskandidaterna. Den kräver att båda externa repositoryn innehåller
snapshot med exakt källtagg och rätt backupklass. Kör utan `--apply` för
torrkörning. Väntande uppladdning eller skyddad punkt gallras inte.

## Historisk migrering och lokal konsolidering

`migrate-historical-backups.py` läser de 24 granskade produktionspunkterna i
`RADERINGSKANDIDATER.md` och kör filbaserad migrering, Restic-kontroll, full
fjärråterställning och isolerat PostgreSQL-prov för varje punkt. En privat
0600 JSONL-kvittens i `~/.local/share/matrik-offsite/` gör körningen
återupptagbar. Äldre scheman verifieras mot just de tabeller som finns i
ursprungsmanifestet; nya backupper använder fortfarande hela aktuella
databasavtrycket. De två D-backupperna och den första driftsättningspunkten
kan migreras med `backup-offsite.py backup --historical --backup-dir SÖKVÄG`;
använd även `--protect-deployment` för den bevarade driftsättningspunkten.
Ingen migrering raderar källan.

`migrate-source-archive.py ARKIV` stöder endast de två granskade källarkiven.
Det packar upp vanliga filer och kataloger till en privat temporär katalog,
sparar ett krypterat manifest med ursprunglig arkivhash, filhashar, tid,
rättigheter och ägar-ID, och återläser samt kontrollerar varje fil från Drive.
Restic får enskilda filer och kan därmed deduplicera dem. Ursprunglig
arkivcontainer kan inte förväntas återskapas byte för byte från de uppackade
filerna; bevara lokalt arkiv tills dess logiska innehåll och metadata är
godkända som ersättning. Den gamla `/home/oscar/projects/matrik/.local` kan
bevaras separat med `migrate-legacy-local.py`; även den kör full återställning
och hashkontroll innan någon lokal radering ens kan föreslås. Historiska
tokenfiler behandlas som hemligheter, även om de numera är inaktuella.

## Google Drive-återställning efter total datorförlust

1. Öppna Matrik Recovery Kit i Bitwarden från en annan enhet. Installera
   Restic, rclone, Docker och Node.js 22+ på ny dator. Klona exakt önskad
   Matrik-revision från GitHub.
2. Återskapa privat `rclone.conf` och Restic-lösenordsfil med rättigheter 0600.
   Använd samma OAuth-klient-ID. Om token inte längre fungerar, återauktorisera
   `matrik-drive` med den klientens ID och hemlighet enligt kitet.
3. Sätt de tre repositoryvariablerna ovan. Kör `restic snapshots` och
   `restic check --read-data`. Välj ett komplett redaktionellt snapshot och
   kör `backup-offsite.py restore-test` mot en separat testcontainer.
4. Återställ önskat snapshot till en privat tom katalog med `restic restore
   SNAPSHOT-ID --target /privat/restore`. Snapshotets `manifest.json` listar
   filhashar. `files/` innehåller tidigare `files.tar.gz` uppdelat i filer,
   `database.dump` är den konsistenta PostgreSQL-dumpen och `editorial/`
   innehåller arbetsbok och Drive-original. Följ sedan återställningsordningen
   i `docs/drift-omgang-d.md`; starta inte en skrivbar app innan databas,
   filhashar, behörigheter, revision och offlineköer har bedömts.

## Övervakning och andra kopian

`backup-monitor.py` ger status 0 när en operativ extern backup lyckats senaste
48 timmarna, den redaktionella är högst 8 dagar gammal
och minst 5 GiB är ledigt. Den returnerar felstatus först när ett problem är
varaktigt eller diskutrymmet kritiskt; enstaka misslyckade återförsök ger
inget eget larm. Status sparas privat i
`~/.local/share/matrik-offsite/status.json` och motsvarande Dropbox-status.
Den aktiverade monitortimern kör `--notify`, sparar vilka problem som redan
aviserats och skickar endast en ny skrivbordsavisering när ett nytt problem
uppstår. Alla problem finns också i systemd-journalen. Lokal
skrivbordsavisering når inte en avstängd dator; en separat extern kanal är
ett kvarstående förbättringsbeslut. Retention larmar efter 35 dagar utan
lyckad körning från aktiveringstidpunkten.

## Oberoende Dropbox-repository och tvåmålskörning

Oscar har godkänt ett separat, krypterat Matrik-Restic-repository direkt på
sin befintliga Dropbox utan lokal synkronisering eller nytt abonnemang.
Destinationen är `rclone:matrik-dropbox:Backups/Matrik/restic`, med eget
Restic-lösenord. `~/.config/matrik-backup/dropbox-rclone.conf` innehåller
endast Dropbox-remote; Dropbox-återställning ska fungera utan Drive-konfiguration.
Vid etablering rapporterade Dropbox 2 023 424 096 770 byte ledigt. Repositoryt
skapades med Drive-repositoryts chunkerparametrar för deduplicerbar `restic copy`.
Ett syntetiskt test klarade `check --read-data` och återläsning med enbart
Dropbox-konfigurationen. Oscar bekräftade därefter att uppdaterat Matrik
Recovery Kit med båda separata lösenorden, repositoryadresser, fulla
rclone-konfigurationer och instruktioner är läsbart i Bitwarden från en annan
enhet. Inga hemligheter ingår i Git.

De 44 befintliga Drive-snapshoten kopierades med `restic copy` till Dropbox.
Samtliga motsvarande par har identisk ursprunglig tidpunkt, filtree, sökvägar
och taggar, inklusive `historical` och `deployment`; de nya fullständiga ID:na
finns i `docs/granskning-74-dropbox-2026-12-10/SNAPSHOT-MAPPING.md`.
Den aktuella kompletta produktionspunkten `2026-12-10T17-39-02-724Z` skapades
separat hos båda leverantörerna. Den återlästes från vardera, kontrollerades
mot 524 filposter och återställdes i isolerad PostgreSQL med samma
ursprungsmanifesthash. Dropbox-provet använde en konfiguration utan Drive.
En fullständig Dropbox-kontroll läste 399/399 datapack för de första 45
snapshoten utan fel; efter den nya kompletta punkten lästes **401/401 datapack
för 46/46 snapshot utan fel**. Inga verkliga snapshot har gallrats. Den avbrutna första överföringen
lämnade 64 extra duplicerade objekt; `restic check` bedömer dem som icke
kritiska. De får inte prunas utan separat beslut. Drive-repositoryt upptar
cirka 7,01 GB och Dropbox-repositoryt cirka 8,14 GB före sådan städning.

Källarkiven och gamla `.local` har tidigare återställts och hash-/metadata-
verifierats från Drive. Dropbox-kopiorna har identiskt filtree och ingår i
full packläsning. En byteidentisk rekonstruktion av de ursprungliga
komprimerade arkivcontainrarna är inte garanterad; det är filernas logiska
innehåll och metadata som har säkerhetskopierats.

Den privata filen `~/.config/matrik-backup/targets.json` (0600) beskriver
separata repository-, lösenords-, rclone- och statusfiler för `drive` och
`dropbox`. `MATRIK_OFFSITE_TARGETS_FILE` pekar på den. Det aktiva
`scripts/backup-multi.py` skapar **en** verifierad lokal backup med befintlig
runner, vilket gör PostgreSQL-dump och redaktionell Google-export en gång.
Sedan anropas befintlig `backup-offsite.py` för varje destination var för sig.
En lyckad destination påverkas inte av fel hos den andra. En privat
`.matrik-multi-pending.json` bevarar den äldsta ännu olösta lokala punkten per
felande destination för återförsök. Den lokala gallringsplanen skyddar denna
punkt. Om en nyare punkt når destinationen tas den äldre väntande markören
bort. Den lokala kapacitetskontrollen stoppar fortsatt tillväxt vid långvarigt
fel utan att gallra fungerande punkter.
`backup-monitor.py` kan läsa båda statusfilerna och larmar först vid
varaktig försening per destination; kritisk disk rapporteras en gång.

De befintliga operativa och redaktionella systemd-enheterna använder
`backup-multi.py` i stället för den tidigare enmålsingången. Startschemat
är lika för båda leverantörerna:
operativt dagligen, redaktionellt veckovis och 14 dagliga, 8 veckovisa,
12 månatliga, 2 årliga perioder per klass och repository. Båda har tillräcklig
ledig kvot för denna historik. Perioderna kan justeras separat efter uppmätt
tillväxt och återställningsbehov; `historical` och `deployment` är skyddade
tills särskild bevarandeplan godkänts. Under opt-in-spärren för
`prod:deploy` skapar först en komplett lokalt verifierad redaktionell punkt
med `backup-local-runner.py`. Den lokala punkten märks sedan som skyddad innan
`backup-multi.py` skickar den direkt till båda externa målen. Varje mål får en
egen Restic-uppladdning, repositorykontroll, återläsning, filkontroll och
isolerad PostgreSQL-återställning. Kodbytet blockeras tills **båda** målen har
verifierat samma punkt. Det undviker att först ladda upp och återställa en
oskyddad kopia som därefter skickas igen med deployment-tagg. Om körningen
avbryts efter att punkten har skyddsmärkts finns den lokala kopian kvar och
ett väntande mål kan återförsökas utan ny export. `prod:rollback` fortsätter att använda befintliga
lokala journal- och dataskyddskontroller. Den journalrefererade rollbackpunkten
flyttas inte.

Backupkörningarnas JSON-resultat innehåller nu tidsmätningar för export,
uppladdning och verifieringssteg. Vid tvåmålsdriftsättning redovisas per mål
även repositorykontroll, återläsning, filverifiering och databasverifiering.
Offsite-återläsning begränsas till snapshotens exakta Matrik-underkatalog; den
återställer inte metadata för värddatorns `/tmp`-katalog.
Tiderna är endast diagnostik; de påverkar inte vad som räknas som godkänd
backup eller återställningskontroll. Leverantörernas råa diagnostikutdata
fortsätter att hållas borta från terminal och journal.

För framtida driftsättningar ska `deployment`-skyddet omprövas först när
journalen inte längre refererar punkten, en nyare komplett punkt har
återställningsverifierats och frånkopplade enheters köer har kontrollerats.
Gör detta vid varje godkänd övergång eller minst månadsvis; skyddade
driftsättningspunkter får inte ackumuleras utan en daterad granskningslista.
Den första bevarade driftsättningspunkten och de migrerade historiska punkterna
fortsätter vara skyddade tills deras särskilda bevarandeplan beslutats.

Efter separat godkännande 2026-12-11 togs **den lokala kopian** av den första
bevarade driftsättningspunkten bort efter full återställning från båda mål.
Dess skyddade externa `deployment`-snapshot finns kvar. Samma godkännande
omfattade fyra andra exakt namngivna äldre lokala punkter; se
`docs/granskning-74-slutlig-optimering-2026-12-11/` för ID-par och kvitton.

Övergången har nu godkänts. De tidigare punkterna ovan beskriver motivet till
den befintliga tvåmålsimplementationen; faktisk driftsstatus finns nedan.

## Permanent automatiskt flöde

De befintliga `matrik-backup.timer` (daglig) och
`matrik-editorial-backup.timer` (veckovis) behålls. Endast deras tjänsters
`ExecStart` byts via versionshanterade drop-ins under `ops/systemd/` till
`backup-multi.py`. Den kör den befintliga verifierade lokala exporten **en
gång** och därefter oberoende uppladdning, Restic-kontroll, filåterläsning och
isolerad PostgreSQL-återställning för Drive och Dropbox. Vid tillfälligt
leverantörsfel bevaras en privat väntande markör. `matrik-backup-retry.timer`
försöker igen var tredje timme utan ny PostgreSQL-/Google-export.

`matrik-backup-check.timer` läser samtliga datapack varje vecka;
`matrik-backup-restore.timer` återställer senaste kompletta redaktionella
punkt från vardera leverantören i isolerad databas varje månad.
`matrik-backup-retention.timer` kör månadsvis ny torrkörning, avvisar
historiska och skyddade punkter, och tillämpar 14 dagliga, 8 veckovisa,
12 månatliga och 2 årliga perioder **per klass och repository**. `prune` körs
inte. `matrik-backup-local-retention.timer` får dagligen ta bort endast
nya, verifierade, oskyddade punkter efter aktiveringsstämpeln. Dess
förkontroll kräver motsvarande snapshot hos båda leverantörerna. De äldre
31 lokala kandidaterna berörs inte.

Privat `~/.config/matrik-backup/production.env` innehåller sökvägar till
targets, journal och aktiveringsstämpel. Den innehåller inga lösenord; deras
separata filer är 0600. Den aktiva äldre produktionsrevisionen använder ännu
sin privata miljövariabel för bakåtkompatibilitet. Den nya runnern använder
endast `config/backup-policy.json`; behåll den äldre privata inställningen tills
den äldre produktionsrevisionen inte längre kan återställas. Överstiger den
skyddade historiken den auktoritativa kvoten stoppas nästa nya export hellre
än att gallra fungerande backupper. `matrik-backup-monitor.timer`
kontrollerar varje timme de två statusfilerna: operativ punkt högst 48 timmar,
redaktionell högst åtta dagar, full integritetskontroll högst åtta dagar,
isolerat återställningsprov högst 35 dagar, retention högst 35 dagar efter
aktivering och minst 5 GiB lokalt ledigt. `backup-monitor.py --notify`
skickar en skrivbordsavisering endast när ett nytt olöst problem uppstår och
skriver samtidigt problemet i systemd-journalen. Journalen kvarstår även om
ingen grafisk session kan visa skrivbordsaviseringen.

`prod:deploy` läser samma privata miljöfil. När
`MATRIK_DEPLOY_OFFSITE_REQUIRED=1` krävs ett skyddat och fullständigt
återställningsverifierat snapshot hos minst en leverantör innan kodbyte.
Misslyckande hos den andra sparas för återförsök. Den lokala
driftsättningspunkten stannar på sin journalrefererade sökväg och
`prod:rollback` använder oförändrade dataskyddskontroller.

### Återställ från endera leverantören efter total förlust av Lenovard

1. Öppna `Matrik Recovery Kit` i Bitwarden **på en annan enhet**. Hämta
   repositoryadress, separat Restic-lösenord, full rclone-konfiguration och
   OAuth-instruktion för vald leverantör. Klona Matrik från GitHub på ny dator
   och installera Restic, rclone, Docker, PostgreSQL-verktyg och Node.js.
2. Skapa privat lösenordsfil och rclone-konfiguration (0600). Använd endast
   vald leverantörs remote. För Drive måste samma OAuth-klient-ID med
   `drive.file` återauktoriseras om token saknas; Dropbox kan auktoriseras
   oberoende. Sätt `RESTIC_REPOSITORY`, `RESTIC_PASSWORD_FILE` och
   `RCLONE_CONFIG` för enbart detta repository.
3. Kör `restic snapshots --json` och `restic check --read-data`. Välj ett
   komplett redaktionellt snapshot; kör `restic restore ID --target
   /privat/tom-katalog`. Verifiera `manifest.json` mot SHA-256 för alla
   enskilda filer. `database.dump` är den konsistenta PostgreSQL-dumpen;
   `files/` innehåller publicerade och lokala filer och `editorial/`
   innehåller arbetsbok och originalbilder.
4. Återställ dumpen i **separat** PostgreSQL-container och kör
   `scripts/verify-backup.js` med återställd snapshotkatalog. Kontrollera
   databasavtryck, publicerade filer och redaktionella original. Följ
   `docs/drift-omgang-d.md` för ordningen vid verklig återstart, kontrollera
   revision, behörigheter och frånkopplade enheters köer innan appen blir
   skrivbar. Drive behöver aldrig användas för en Dropbox-återställning.

### Enhetsinstallation och kontroll

Versionshanterade enheter finns under `ops/systemd/`; installerade kopior
finns i `~/.config/systemd/user/`. Kontrollera med `systemctl --user cat
matrik-backup.service matrik-editorial-backup.service`, `systemctl --user
list-timers --all`, `systemctl --user status matrik-backup.service` och
`journalctl --user -u matrik-backup.service`. Kör retention manuellt enbart
som `python3 scripts/backup-retention-multi.py plan`; verklig `apply` kräver
särskild driftavsikt och får aldrig användas som test. Lokal plan körs genom
`backup-local-retention.py` utan `--apply`.

### Aktiveringskontroll 2026-12-10

Produktionsrevision `02bac31bc2e5c34a751f62b18f541fa8a8c1d11f` driftsattes
med det standardiserade `prod:deploy`-flödet. Den aktuella journalrefererade
rollbackpunkten är
`/home/oscar/.local/share/matrik-production-backups/2026-12-10T19-12-45-041Z`.
En verklig daglig automatisk körning via `matrik-backup.service` skapade
`2026-12-10T19-24-14-101Z` och verifierade Drive-snapshot
`855ffdee92a0265142b3f5f49fb387d5106665efb5137de94988f23a4b4c71e7`
och Dropbox-snapshot
`19b8636649652e603da09b39e389067075d3b50ee6bd6acf6050f07842f32a53`.
En verklig komplett körning via `matrik-editorial-backup.service` skapade
`2026-12-10T20-03-25-306Z` och verifierade Drive-snapshot
`de63153f8b9025e57ad004e1bb0c3c6b23a6752a0beda389062e54cd311a14b5`
och Dropbox-snapshot
`8edc94cee8385ef5e3a80d121ba0f6735ad92d4dca995ac31986f53429c97397`.
Full `restic check --read-data`, månatligt isolerat återställningsprov,
återförsökstjänst, monitor och lokal gallringskontroll lyckades för båda mål.
Den lokala gallringskontrollen hade inga godkända kandidater och raderade
ingenting.

Vid den följande driftsättningen 2026-12-11 blev den aktuella revisionen
`f0aeccd6d72f822a44d47fdbd9ad7b452a59f139` och journalpunkten
`/home/oscar/.local/share/matrik-production-backups/2026-12-11T07-59-50-049Z`.
De två ovan nämnda ordinarie lokala punkterna från 2026-12-10 togs då bort av
den godkända automatiska lokala retentionen efter torrkörning; deras externa
snapshot finns kvar. Den äldre journalpunkten `2026-12-10T19-12-45-041Z`
bevarades. För aktuellt läge ska `prod:status`, journalen och lokala kataloger
alltid kontrolleras på nytt.

## Slutlig lokal optimering 2026-12-11

Granskning och exakta mätvärden finns i
`docs/granskning-74-slutlig-optimering-2026-12-11/`. Den gamla
utvecklingskatalogen `.local` i projektets arbetskopia har återlästs helt
isolerat från Dropbox och jämförts fil för fil (SHA-256, lägen och
ändringstider) mot 4 688 källfiler. Både Drive- och Dropbox-snapshoten är
historiskt skyddade. Äldre OAuth- och sessionsfiler i katalogen får aldrig
läggas i Git eller skrivas ut i driftloggar. Behandla dem fortsatt som
historiska hemligheter; kontrollera aktiv användning innan en eventuell
rotation eller återkallelse. `print:deck` skapar vid behov en ny `.local/print`
i den arbetskopia där exporten körs. Den nya katalogen är en ny, separat
export och får inte förväxlas med den borttagna äldre katalogen.

### Framtida lokala driftsättningspunkter

`backup-local-retention.py` bevarar alltid journalens senaste rollbackpunkt.
Äldre punkter från tiden före aktiveringsstämpeln ingår inte i automatisk
gallring. För en äldre, senare skapad journalförd driftsättningspunkt krävs
alla följande villkor innan den lokala katalogen kan frigöras:

1. Minst sju dygn har gått sedan den nya aktuella driftsättningen.
2. En ännu nyare komplett lokal redaktionell backup finns och dess snapshot
   är återställningsverifierat hos **båda** leverantörerna.
3. Den äldre punkten har kvar skyddade `deployment`-snapshot hos båda
   leverantörerna.
4. En privat daterad granskning, yngre än ett dygn och gjord efter
   sjudagarsperioden, bekräftar att incidenter, migrationer och
   frånkopplade enheters köer inte behöver den gamla lokala punkten.

Granskningen läses från sökvägen i
`MATRIK_DEPLOYMENT_RELEASE_REVIEWS` (0600, utanför Git). JSON-objektet
nycklas med backupkatalogens exakta tidsstämpel och innehåller
`reviewedAt` (ISO 8601), `incidentsResolved`, `migrationsResolved` och
`offlineQueuesReviewed` med värdet `true`. En saknad, gammal eller osäker
granskning innebär bevarande och en deduplicerad monitoravisering. Detta
kräver en faktisk driftgranskning och ska inte fyllas i schablonmässigt.
Kör `python3 scripts/backup-local-retention.py` för plan utan radering.
Systemd-timern kör `--apply` enligt denna spärr och skriver
`.matrik-local-retention-status.json` för övervakningen. Journalinlägg och
externa snapshot påverkas aldrig av lokal frigivning.

### Hämta skyddad backup från extern leverantör

Efter verifierad inläsning av privat produktionsmiljö, konfigurerade mål och
en **isolerad** PostgreSQL-testcontainer kan en historisk skyddad punkt
hämtas med:

```bash
python3 scripts/backup-hydrate-deployment.py --provider drive --snapshot FULLSTÄNDIGT-ID
# eller --provider dropbox --snapshot FULLSTÄNDIGT-ID
```

Verktyget kontrollerar att snapshoten har `matrik`, `editorial` och
`deployment`, kräver minst 8 GiB ledigt före hämtning, återläser filerna i en
privat temporär katalog, verifierar manifest, filhashar och databas i den
isolerade containern och publicerar sedan katalogen under
`~/.local/share/matrik-hydrated/`. Det ändrar varken produktion eller
driftsättningsjournal. För verklig rollback krävs fortfarande
`prod:rollback`-verktygets dataskyddskontroller; hämtad historisk databas får
inte skrivas över senare användardata utan separat beslutad återställningsplan.

En färsk kalenderretentionsplan kördes före första verkliga retentionen.
Endast två oskyddade ordinarie snapshot per leverantör glömdes; `prune`
kördes inte. Alla 41 ursprungligen kopierade `historical`-punkter och samtliga
skyddade driftsättningspunkter behölls. Ett ursprungligen kopierat oskyddat
operativt ID-par samt ett separat, äldre oskyddat redaktionellt ID-par är
historiska verifieringsuppgifter, inte längre aktiva återställningspunkter.
Historiska lokala raderingskandidater berördes inte. Den exakta reviderade
listan finns i `docs/granskning-74-backup-2026-12-10/RADERINGSKANDIDATER.md`.
Två tidigare listade lokala redaktionella kataloger saknas redan; orsaken är
ännu inte fastställd. Deras externa `historical`-punkter finns kvar.

Den auktoritativa lokala kvoten kan stoppa nya exporter om skyddad historik
överskrider den. Monitorn rapporterar då
uteblivna körningar. Skrivbordsaviseringar kräver en aktiv grafisk session;
systemd-journalen sparar alltid felorsaken.

### Slutlig lokal rensning 2026-12-10

Oscar godkände exakt de 27 återstående kandidaterna i den granskade bilagan
`docs/granskning-74-aktivering-2026-12-10/RADERINGSKANDIDATER.md`.
Alla 27 passerade en ny kontroll av sökväg, filbyte, lokalt manifest eller
arkiv-SHA-256, skyddade snapshot-ID:n hos båda leverantörerna och
produktionsjournalens rollbackreferenser. Därefter raderades exakt dessa
lokala objekt, utan undantag. Före/efter-mätning och varje sökväg finns i
`docs/granskning-74-slutlig-rensning-2026-12-10/`. Ledigt utrymme ökade med
41 475 379 200 byte (41,48 GB). Den lokala produktionsbackupkatalogen
innehåller därefter cirka 8,62 GB filbyte. Inget externt snapshot raderades.

De två redan saknade redaktionella katalogerna från 2026-12-09 är mycket
sannolikt borttagna av den tidigare produktionsrevisionens `backup-instance.js`:
den körde `pruneVerifiedBackups` efter varje fullständig backup och behöll
endast åtta redaktionella kataloger. Körningarna den 10 december skapade
fler redaktionella punkter och skulle enligt koden ta bort just de två äldsta.
Journalen loggar inte enskilda raderade sökvägar, så detta är en slutsats av
kod och tidsföljd. Båda externa `historical`-kopiorna finns kvar. Nuvarande
lokala gallring kräver en punkt senare än aktiveringsstämpeln, två verifierade
externa motsvarigheter och avsaknad av skyddsmärke eller journalreferens.

Kvoten behålls oförändrad efter rensningen: där finns marginal för nästa
operativa och kompletta backup, samtidigt som taket stoppar ackumulering av
nya lokala punkter. Den läses från `config/backup-policy.json` och kan ändras
avsiktligt där. Följ upp efter några schemalagda körningar. Aviseringskanalen
har provats från en systemd-tjänst mot den aktiva
skrivbordsaviseringstjänsten; den återgav ett aviserings-ID och exitkod 0.
Enhetstest verifierar att ett löst fel återställer spärren så att ett senare
nytt fel åter kan aviseras. Skrivbordsavisering kräver fortfarande en aktiv
grafisk session; journalloggen finns även utan sådan session.

### Äldre arbetskopior 2026-12-11

De två separat godkända arbetskopiorna `matrik-households-d` och
`matrik-i18n-pwa` avvecklades med `git worktree remove` efter att privata
filer, tre äldre D-backupper och en konsistent dump av `matrik_d_test`
kopierats till båda krypterade repositoryn. Varje punkt har ett eget
`historical`-snapshot, och en fullständig återläsning av filer och metadata
matchade originalet från respektive leverantör. De ursprungliga
backupklasserna och manifesttiderna finns i
`docs/granskning-74-arbetskopior-2026-12-11/INVENTERING.md`; snapshot-ID:n
och återställningsresultat finns i samma mapps `RESTIC-VERIFIERING.json`.
Git-grenarna finns kvar. Den separata Docker-containern och dess volym med
flera testdatabaser ingick inte i raderingsgodkännandet och finns kvar.
En fullständig Dropbox-kontroll med `restic check --read-data` avslutades med
exitkod 0: 59 snapshots och 576 datapaket lästes utan fel. Restic noterade 64
extra objekt som ett icke-kritiskt utrymmesfynd; ingen `prune` kördes.
Återställ en punkt genom att välja dess ID i rapporten och använda Restic
`restore` mot en isolerad privat katalog enligt återställningsinstruktionerna
ovan; de historiska punkterna får inte gallras utan nytt beslut.
