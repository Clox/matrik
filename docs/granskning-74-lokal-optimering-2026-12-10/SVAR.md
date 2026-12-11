# Matrik – skrivskyddad inventering av ytterligare lokalt diskutrymme

## Läget 2026-12-10

Inga befintliga datafiler, backupkonfigurationer, produktionsinstallationer eller externa snapshot har ändrats eller raderats. Endast denna granskningsrapport har lagts till, ännu utan commit. Ledigt på `/` vid inventeringens början: **84 192 440 320 byte (84,19 GB)**; vid slutkontrollen **83 979 550 720 byte (83,98 GB)**. Skillnaden beror på annan pågående diskanvändning, inte rensning i denna uppgift. Utvecklingsgrenen `codex/matrik-backup-infrastructure` var ren och synkad med `origin` före rapporten, HEAD `23b9beeaf93c651d1a7536b6068a0a61b78f175c`. Aktiv produktion kör från `/home/oscar/projects/matrik-production` på `02bac31bc2e5c34a751f62b18f541fa8a8c1d11f` med ren arbetskopia. Utvecklingsservern kör från `/home/oscar/projects/matrik`, men med privat datakatalog `/home/oscar/.matrik-development`.

Storlekar nedan är **allokerade byte på filsystemet** (`du -B1`), alltså ungefärligt verkligt frigörbart utrymme. Träd och Dockerlager dubbelräknas inte i totalsummorna.

## Gamla `.local`

`/home/oscar/projects/matrik/.local` upptar **11 596 390 400 byte (11,60 GB)**, med 4 688 filer och 11 582 255 834 logiska filbyte. De största delarna är:

| Exakt sökväg under `/home/oscar/projects/matrik/.local/` | Allokerat | Innehåll |
| --- | ---: | --- |
| `tarot-implementation` | 3 805 691 904 | Poker- och tarotexporter, kortbilder, kontrollrapporter och äldre arbetskod. `export-tarot` och `export-tarot-verified` är var för sig cirka 1,28 GB; bara två kortbilder, checklista och manifest skilde dem åt i filjämförelsen. |
| `print` | 2 132 779 008 | Färdiga tryckpaket, PDF, provbilder och orderunderlag, varav `Matrik-MPC-Tarot-78-2026-11-24` 1 635 655 680 byte. Tidigare levererade exakta filer kan inte förutsättas bli byteidentiska vid ny rendering. |
| `card-review-v1` | 1 166 946 304 | Historiska framsidor, prototyper, förslag och granskningsrapporter. |
| `image-cache` | 657 477 632 | Bildcache som kan återskapas, men gamla resultat bevaras i historiskt snapshot. |
| Övriga underkataloger och rotfiler | 3 833 495 552 | Bland annat kompositions-, foto-, import- och kortstudier, gamla måltidsplaner, testresultat, token och sessioner. |

**Aktiv användning:** Produktionsservern kör från en annan arbetskopia. Den körande utvecklingsservern har `MATRIK_PUBLISHED_DIR`, bildcache, priser och sessioner under `~/.matrik-development`; inga öppna filhandtag från de granskade Matrikprocesserna pekar in i gamla `.local`. Den beständiga utvecklingskatalogen upptar 626 520 064 byte. Kortverktyget `print:deck` använder däremot `.local/print/...` som standard för *nya* exporter; katalogen skapas vid behov. Äldre ad hoc-skript under `.local` använder sina gamla projektfiler vid manuell körning. De ska vid behov återställas ur historiken före användning. GitHub bevarar versionshanterad programkod; det garanterar inte historiska print-/bildoriginal.

**Förändring sedan migreringen:** Ny genomräkning av samtliga 4 688 filer, storlek, SHA-256, rättigheter och mtime gav källavtrycket `ac6b73b871052ce58ed30836315ab3116c6802942bb166b6735f85a36205cc05`, exakt det som ligger på `legacy-local`-snapshoten. Inga filer är nyare än migreringspunkten. Drive-ID `0b6f87ea99d50432878bff64e1e16cf37e92fb4bb6ab29f714f81847662b757c`; Dropbox-ID `0789b2e3a27cbd9f5a83c2a31367d1cbbaedd5292a35e3b8e27f85e463310aa0`. Båda snapshoten finns kvar med `historical` och `legacy-local`. `restic check` utan dataomläsning lyckades mot båda repositoryn under denna inventering. Tidigare full Drive-återläsning jämförde alla 4 688 filer och metadata; tidigare Dropbox-verifiering omfattade snapshotets filträd och datapack, men **inte en ny fullständig återläsning av just detta 11,58 GB-träd**. Full Dropbox-återläsning och jämförelse bör därför göras innan lokal radering.

`token.json` och `sessions.json` finns i den historiska katalogen. Innehållet har inte skrivits i rapport eller Git. Granska om token fortfarande har behörighet; återkalla eller rotera den i separat plan efter kontroll av aktiva integrationskonton. Historiska token i krypterad backup bör fortsatt behandlas som hemligheter.

**Rekommendation:** Avveckla hela gamla `.local` i en separat godkänd engångsåtgärd efter fullständig isolerad Dropbox-återställning och slutlig kontroll av autentisering samt eventuella pågående manuella tryckjobb. Förväntad vinst **11,60 GB**. Avveckling tar bort lokala historiska tryckfiler och ad hoc-verktyg; produktionens aktiva datakatalog och `~/.matrik-development` påverkas inte. Skapa nya print-exporter i en uttryckligt vald arbetskatalog när de behövs.

## Åtta kvarvarande lokala produktionspunkter

Roten `/home/oscar/.local/share/matrik-production-backups` upptar **8 620 347 392 byte (8,62 GB)** inklusive små lås- och prisfiler. Sökvägarna i tabellen är under denna rot. Externa ID:n kontrollerades på nytt med `restic snapshots`; `restic check` lyckades mot båda repositoryn (Drive 47, Dropbox 48 snapshot). `restic check --read-data` och isolerade PostgreSQL-återställningar har tidigare dokumenterats för den aktiva infrastrukturen, men inga nya fulla återställningar gjordes i denna skrivskyddade inventering.

| Lokal katalog | Allokerat | Drive / Dropbox | Bedömning |
| --- | ---: | --- | --- |
| `2026-12-09T23-00-46-149Z` | 608 477 184 | Inga aktuella ID:n; äldre oskyddade punkter glömdes av kalenderretention | **Behåll.** Saknar nu verifierad extern motsvarighet. Kan prövas för borttagning först efter separat återbackup och återställningsprov, eller ett särskilt beslut om att dess unika historiska tidpunkt inte behövs. |
| `2026-12-10T11-11-31-258Z` | 1 234 264 064 | `59111da33471d51a7e630fb6c04676805bfb64aa1592021a779d63c59832f987` / `52c673b9c7b613978f6c8de4ea7c2b7fa67784fc457c1f7b83cc7676aac54d19` (även ett andra ID-par finns) | **Villkorad kandidat.** Äldre skyddad deploypunkt, refereras av ett *äldre* journalinlägg. Nuvarande retention skyddar alla journalinlägg; skydd och journalpolicy måste ändras och prövas före radering. |
| `2026-12-10T17-39-02-724Z` | 1 233 666 048 | Inga aktuella ID:n; tidigare verifierade ordinarie ID:n har glömts av retention | **Behåll.** Komplett redaktionell punkt utan nuvarande extern motsvarighet. Samma stoppvillkor som ovan. |
| `2026-12-10T18-59-35-227Z` | 1 233 674 240 | `6f9aab93fa43344ef74d1f31933e12542f85136e489bffb35d2f396cc0a853fb` / `a183e61db0e72ca714b063dae30cbcb733eb8045d41959072f9da30b44152a73` | **Villkorad kandidat.** Skyddad deploypunkt som inte refereras av journalens senaste rollback. Kontrollera varför skyddet sattes; frigör först efter godkänd skyddsrelease och återställningsprov. |
| `2026-12-10T19-12-45-041Z` | 1 233 670 144 | `064ef98731b6115e6ace69b3e94b06424eac70e8aa6a747c7406e715e609b3ba` / `b706693a86292348e18cf924d58539ddbd4604045c94ac7142bf26178d58ebbc` | **Behåll.** Aktuell journalrefererad rollback på exakt lokal sökväg; används av dagens `prod:rollback`. |
| `2026-12-10T19-24-14-101Z` | 608 473 088 | `855ffdee92a0265142b3f5f49fb387d5106665efb5137de94988f23a4b4c71e7` / `19b8636649652e603da09b39e389067075d3b50ee6bd6acf6050f07842f32a53` | **Behåll.** Senaste fungerande operativa punkt. |
| `2026-12-10T20-03-25-306Z` | 1 233 666 048 | `de63153f8b9025e57ad004e1bb0c3c6b23a6752a0beda389062e54cd311a14b5` / `8edc94cee8385ef5e3a80d121ba0f6735ad92d4dca995ac31986f53429c97397` | **Behåll.** Senaste kompletta redaktionella punkt. |
| `bevarade-forsta-driftsattningen/2026-12-09T10-05-59-669Z` | 1 234 423 808 | `a9af7c5ffce3e1397f0c3ad83405d82ad6b8edb171be81bf7f3fdfae5d33bd3c` / `c1ed043ec42ae3191d661f36e8b1cdfd7ef34f5814fa3ec1335ccfb16e856390` (`historical,deployment`) | **Separat beslut.** Första D-driftsättningen har historiskt värde. Ingen aktuell rollbackreferens; lokal radering kan frigöra 1,23 GB med externt skydd kvar, men först efter särskilt återställningsprov och beslut att lokal kopia inte krävs. |

Det nuvarande `prod:rollback` läser **senaste** driftsättningsjournalen och jämför dess lokala backup med en ny full backup innan kodbyte. Det kan inte idag rulla tillbaka från en godtycklig äldre extern punkt. En framtida säker väg är att välja ett externt snapshot från Drive *eller* Dropbox, återställa det till en temporär katalog, verifiera manifest och databas isolerat, och först därefter exponera det på förväntad lokal sökväg under produktionslåset. Det kräver kodändring och separat test; ingen sådan funktion har införts här. Äldre journalreferenser bevaras nu av den lokala retentionen även när de inte längre är senaste rollback.

## Annan Matrik-lagring

| Exakt sökväg | Allokerat | Bedömning |
| --- | ---: | --- |
| `/home/oscar/.matrik-development` | 626 520 064 | Aktiv beständig utvecklingsmiljö; **behåll**. |
| `/home/oscar/projects/matrik-production/.local/published` | 625 537 024 | Aktiva publicerade produktionsfiler; **behåll**. |
| `/home/oscar/.codex/worktrees/matrik-households-d/matrik/.local/backups/complete` | 2 450 919 424 | Tre lokala backuper från 7 december i ett äldre worktree. Ingen verifierad tvåmålsreferens identifierad; **ingen raderingskandidat ännu**. Kontrollera unik databas-/katalogdata och branchens behov separat. |
| `/home/oscar/.codex/worktrees/matrik-households-d/matrik/.local/published` | 626 384 896 | Samma 218 bildfiler och 624 403 062 logiska bildbyte som aktiv produktion enligt filnamn/storlek. Kan avvecklas med hela worktreet först efter branch- och databedömning. |
| `/home/oscar/projects/matrik-i18n-pwa/.local/nllb-model` | 630 804 480 | Lokal översättningsmodell; användning och återskapning inte verifierad. |
| `/home/oscar/projects/matrik-i18n-pwa/.local/llama.cpp` | 394 199 040 | Käll-/byggträd i separat worktree; branchbehov inte verifierat. |
| `/home/oscar/projects/matrik-i18n-pwa/.local/nllb-venv` | 215 543 808 | Återskapningsbar Pythonmiljö, men inte kontrollerad mot aktiv användning. |
| `/home/oscar/projects/matrik/node_modules` | 479 195 136 | Återskapas med `npm ci`, men används av körande utvecklingsserver; **behåll under aktiv drift**. |
| `/home/oscar/projects/matrik/dist` | 1 892 352 | Återskapningsbart bygge; försumbart för rensning. |

De 218 publicerade bildfilerna under `~/.matrik-development/published/images` och produktionskatalogens `published/images` har olika filnamn men **identiskt SHA-256-innehåll som multiset**, totalt 624 403 062 filbyte vardera. Detta är en funktionsmässigt motiverad dubblering mellan separata miljöer och räknas inte som frigörbart utan miljöändring. Övriga registrerade Matrik-worktrees bör bedömas med `git worktree list` och branchstatus före eventuell avveckling. De tidigare stora migrationsarkiven är borta; `/home/oscar/.local/share/matrik-migration-backup-2026-12-07` upptar bara 8 192 byte och `/home/oscar/projects/matrik-backups` 4 096 byte. Granskningsmappar och skärmbilder i Git är små jämfört med ovanstående, och aktiv produktionskatalog ska inte rensas som en cache.

Docker rapporterar totalt 23,04 GB bilder, varav 10,68 GB som Docker kallar återtagbara, och 17,38 GB byggcache, varav endast 642,8 MB rapporteras återtagbar. Siffrorna gäller **alla projekt**, med delade lager. Ingen mängd kan tillskrivas Matrik säkert utan objektvis granskning; därför ingår Docker inte i frigöringsprognosen. Matriks produktions-, utvecklings- och återställningsdatabaser är aktiva Dockerresurser och ska bevaras.

## Konkret åtgärdsordning och realistisk vinst

1. **Engångsrensning efter separat godkännande:** full Dropbox-återställning av `legacy-local` till isolerad plats, SHA-256-/metadatajämförelse, granskning av `token.json`/`sessions.json` och manuella printjobb; därefter kan `/home/oscar/projects/matrik/.local` avvecklas. **11 596 390 400 byte**.
2. **Två äldre deploypunkter efter regeländring och skyddsrelease:** `2026-12-10T11-11-31-258Z` och `2026-12-10T18-59-35-227Z`. Båda har nu externa skyddade kopior, men nuvarande lokala markörer och journalpolicy måste hanteras. **2 467 938 304 byte**. Tillsammans med steg 1: **14 064 328 704 byte (14,06 GB)**.
3. **Separat historiskt beslut:** första bevarade driftsättningspunkten kan potentiellt ge ytterligare **1 234 423 808 byte**, totalt **15 298 752 512 byte (15,30 GB)**, medan båda externa `historical,deployment`-punkterna behålls.
4. **Först efter ny extern kopia eller uttrycklig värdering av historiken:** `2026-12-09T23-00-46-149Z` och `2026-12-10T17-39-02-724Z` kan potentiellt ge ytterligare **1 842 143 232 byte**. Maximal identifierad vinst i denna backup- och `.local`-grupp: **17 140 895 744 byte (17,14 GB)**. Detta är *inte* en nu godkänd eller direkt säker raderingslista.

Ingen av dessa vinster har realiserats inom inventeringen. De äldre worktree- och översättningsfilerna kan ge ytterligare utrymme senare men kräver egen granskning, och ingår inte i 14,06–17,14 GB-prognosen.

## Långsiktig lokal retention

Föreslagen regel för en ny lokal deploypunkt: skydda tills (a) den inte är senaste journalrefererade rollbackpunkt, (b) en nyare komplett backup har klarat återställningsprov från **båda** leverantörerna, (c) produktionsdata, migrationer och frånkopplade enheters köer har bedömts, och (d) en definierad kort lokal rollbackperiod har löpt ut. Därefter kan en kontrollerad process ta bort lokal hållmarkör och gallra punkten. Extern `deployment`/`historical`-historik behandlas separat och ska inte raderas av denna process. Vid fel behålls punkten och monitor larmar; märkta punkter får inte ackumuleras tyst. Nuvarande kod skyddar äldre journalposter för alltid, så detta kräver en framtida kodändring och test innan aktivering.

Det lokala taket **30 GiB** är säkert men högt när de äldre punkterna väl har avvecklats. Föreslå **12 GiB** efter prov med flera schemalagda och deploy-relaterade körningar, med kvarvarande krav på minst 5 GiB ledigt och larm före taket. Taket ska stoppa ny backup utan att gallra senaste fungerande punkt. Behåll 30 GiB tills reglerna och verklig backupstorlek verifierats; ändra inget i denna inventering.

**Beslut som behövs:** godkännande av exakt raderingsetapp efter full Dropbox-återställning och credentialgranskning; separat beslut om release av de två äldre deploypunkterna och första bevarade punkten; separat hantering av de två punkter som saknar externa snapshot-ID:n. Inga Quire-statusar har ändrats.
