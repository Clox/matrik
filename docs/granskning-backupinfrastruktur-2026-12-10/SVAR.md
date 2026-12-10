# Utredning av Matriks backupinfrastruktur

**Historiskt beslutsunderlag före implementationen.** Den senare piloten,
arkivens bytejämförelse och den aktuella raderingsbedömningen redovisas i
[`../granskning-74-backup-2026-12-10/SVAR.md`](../granskning-74-backup-2026-12-10/SVAR.md).
Uppgifterna nedan beskriver läget vid den första inventeringen.

**Status 10 december 2026:** Inventeringen och en permanent [teknisk plan](../backupinfrastruktur-utredning-2026-12-10.md) är klara. Jag har inte ändrat produktionens backup, laddat upp Matrik-data eller raderat filer.

## Vad som tar plats

| Sökväg | Storlek | Innehåll och följd |
| --- | ---: | --- |
| `/home/oscar/.local/share/matrik-production-backups` | 21 GiB | 26 körningar 7–10 december och en bevarad första driftsättningsbackup. Varje operativ punkt har ett cirka 608 MB stort `files.tar.gz`; redaktionella punkter har ytterligare cirka 597 MB Sheet/Drive-material. 18 operativa och 8 redaktionella körningar. |
| `/home/oscar/projects/matrik-backups/pre-etapper-2026-12-05.tgz` | 11 GiB; 11 220 627 563 byte | Äldre källarkiv med kod, privat konfiguration och `.local`. Unikt innehåll gentemot migrationsarkivet är ännu inte fullständigt jämfört. |
| `/home/oscar/.local/share/matrik-migration-backup-2026-12-07` | 13 GiB | `legacy-source.tar.zst` är 11 274 310 192 byte; två kompletta D-backuper är tillsammans 2 466 002 084 byte. De dokumenterar läget före produktionsbytet. |
| `/home/oscar/projects/matrik/.local` | 11 GiB | Gammal källmiljö, inte aktiv produktionsdata. Mest bild-, tryck- och layoutarbete: `tarot-implementation` 3,6 GiB, `print` 2,0 GiB och `card-review-v1` 1,1 GiB. Innehåller också äldre plan, token och sessioner; filjämförelse krävs innan rensning. |

Retention räknar nu **30 operativa körningar och 8 redaktionella körningar**, inte kalenderdagar och veckor. Upprepade manuella backuper kan därför fylla disken och tränga undan äldre datum. Backupskriptet skapar ett nytt komprimerat arkiv vid varje körning; 22 av 26 sådana arkiv har olika SHA-256 och är olämpliga som enda underlag för effektiv deduplicering. Den uppmätta lediga platsen var 22 GiB vid inventeringen, jämfört med cirka 5 GiB i uppdragsbeskrivningen.

De båda äldre 11 GB-arkivens filförteckningar kunde läsas fullständigt. Efter normalisering av `matrik/`-prefixet delar de **5 121 fil- och katalogposter**; 92 finns endast i `pre-etapper` (bland annat kod och `credentials/`) och 88 endast i `legacy-source` (bland annat senare Androidprov). Samma namn bevisar inte samma filinnehåll. De två D-backuperna har samma databasavtryck och radantal men olika hash för dump, filarkiv och `recipes.xlsx`; båda behöver därför bevaras tills skillnaden utretts.

## Vad som måste bevaras

`prod:status` och `prod:check` verifierade aktiv produktion på `c9269b7` i `/home/oscar/projects/matrik-production`. Ren utvecklingskopia och `origin/main` ligger på `02fcfed`, som innehåller produktionsrevisionen. Senaste produktionsjournalen refererar uttryckligen till `/home/oscar/.local/share/matrik-production-backups/2026-12-10T11-11-31-258Z`; den är markerad som skyddad och **måste ligga kvar för nuvarande `prod:rollback`**. Den bevarade första driftsättningspunkten ligger under `bevarade-forsta-driftsattningen/2026-12-09T10-05-59-669Z` och bör bevaras tills migrationsåterställningen prövats externt. Minst en aktuell operativ och en komplett redaktionell punkt bör också finnas lokalt under övergången.

Produktionsdatabas, konton, hushåll, planer, manuella priser, publicerad katalog, privata filer och osynkade enhetsköer kan inte ersättas av GitHub. Källkod och statiska byggfiler kan hämtas från GitHub på verifierad revision. Google Sheet och Drive-original är en aktuell redaktionell källa, men deras tillgänglighet och fullständighet har inte verifierats här; den redaktionella exporten behövs som oberoende skydd. `matrik.se` är ingen komplett återställningskälla. Utvecklingsdata under `~/.matrik-development` behöver kortare historik än produktionen.

## Rekommendation och utrymme

Återanvänd Matriks `pg_dump -Fc`, manifest med SHA-256, isolerade `pg_restore`, databasavtryck, `prod:deploy`-grind och skyddade driftsättningsbackuper. Komplettera med ett **eget krypterat Matrik-Restic-repository via rclone till Google Drive**, separat från Teleletas repository och utan lokalt synkad Drive-mapp. `teleleta-drive` rapporterade 2 TB total kvot och cirka 1,285 TB ledigt. Tillgång med Matrik-credentials, faktisk kostnad, Restic-storlek och återställning är ännu inte provade. Ingen ny betaltjänst föreslås. En komplett lokal punkt är cirka 1,23 GB; framtida Restic-förbrukning blir baslinjen plus ändrade block och metadata, men den måste mätas i en pilot. Äldre gzip/zstd-arkiv kan uppta tiotals GB externt.

Föreslagen extern retention: **14 dagliga, 8 veckovisa, 12 månatliga och 2 årliga per backupklass**. Lokalt: en aktuell operativ och en aktuell komplett redaktionell punkt samt nödvändiga skyddade driftsättningspunkter. Sätt ett konfigurerbart mjukt tak omkring 3 GiB för ordinarie lokal historik och kontrollera minst 5 GiB ledigt före stor export. Lås alla backupvägar, bygg i temporär privat katalog, städa avbrott och gallra endast efter verifierad ny punkt. Skyddad eller sista fungerande backup får aldrig gallras för att nå taket.

Efter extern uppladdning, full datakontroll, isolerad dekryptering/återställning och en oberoende andra kopia kan ungefär **19 GB** av äldre produktionskörningar bli kandidater om tre lokala punkter behålls. De två D-backuperna upptar **2 466 002 084 byte**; om en är redundant måste avgöras med innehållsjämförelse. Migrationsarkivet och `pre-etapper` kan ge ytterligare **11 274 310 192** respektive **11 220 627 563 byte**. Ett realistiskt första mål är **18–30 GB**, villkorat av verifiering och godkännande. Gamla `.local` ger potentiellt mer, men ingår inte i det första raderingsförslaget.

## Nästa steg före radering eller produktionsändring

1. Jämför filistor och relevanta hashvärden i de två äldre källarkiven mot gamla `.local`; kartlägg unika bildoriginal och migrationsdata. Kontrollera alla referenser från driftsättningsjournalen.
2. Skapa separat Matrik-Restic och ett återställningskit med lösenord och OAuth-klientuppgifter **utanför datorn**. Prova några verkliga snapshot, `restic check --read-data`, dekryptering och `pg_restore` i isolerad miljö. Kontrollera även en andra oberoende kopia av kritisk baslinje.
3. Mät faktisk deduplicering och återstående Drive-kvot. Byt därefter successivt från upprepade `files.tar.gz` till filbaserat Restic-underlag, utan att förlora manifest, databasavtryck eller rollbackreferenser.
4. Inför kalendergallring, utrymmestak, lås, temporär städning och larm. Testa automatisk återställning av ett valt snapshot utan att hämta hela historiken; larma vid 48 timmar utan operativ framgång, försenad redaktionell backup, gallringsfel och kritiskt diskutrymme.
5. Presentera exakt raderingslista med verifieringskvitton för Oscars godkännande. Först därefter ändras aktiv produktionsbackup eller tas gamla arkiv bort. Uppdatera då `AGENTS.md` och driftinstruktionerna för den beslutade lösningen.

Quire #72 gick inte att läsa via tillgänglig webbåtkomst; samordningen bygger på den aktuella koden och projektets dokumentation för uppgift #72. Android-enhet var inte ansluten. Ingen extern Matrik-återställning har verifierats ännu.
