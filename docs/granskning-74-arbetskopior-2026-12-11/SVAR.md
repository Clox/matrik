# Matrik – avveckling av två äldre arbetskopior, 2026-12-11

## Resultat

Båda uttryckligen godkända arbetskopiorna har avvecklats med `git worktree
remove --force` efter att deras privata data återställts och jämförts från
både Google Drive och Dropbox. Ingen produktionsinstallation, beständig
utvecklingsmiljö, Docker-container, Docker-volym eller extern backup har
raderats. Git-grenarna och deras historik finns kvar.

| Avvecklad exakt sökväg | Git-gren och revision | Allokerat före | Mätt ökning av ledigt utrymme vid borttagning |
| --- | --- | ---: | ---: |
| `/home/oscar/.codex/worktrees/matrik-households-d/matrik` | `codex/matrik-households-d` · `1969f409c79f3c6bd9d58aeb8844a64f6775b76a` | 3 576 053 760 byte | 3 576 004 608 byte |
| `/home/oscar/projects/matrik-i18n-pwa` | `codex/matrik-i18n-pwa` · `8071984f38e4da3c332226db6e0466d63d62150a` | 1 274 159 104 byte | 1 273 847 808 byte |
| **Summa** | | **4 850 212 864 byte** | **4 849 852 416 byte (4,85 GB)** |

Ledigt utrymme på `/` var 99 511 513 088 byte vid inventeringens början
och 103 561 363 456 byte efter avveckling och temporär städning, alltså en
nettovinst på 4 049 850 368 byte över hela arbetsperioden. Den direkta
före/efter-mätningen vid de två borttagningarna ovan isolerar själva
avvecklingens effekt; andra samtidiga skrivningar förklarar att periodens
nettosiffra är lägre. Exakta mätningar finns i `AVVECKLING-RESULTAT.json`.

## Externa kopior och återställning

Alla sex poster nedan har taggen `historical` hos båda leverantörerna.
Restic har återställt varje komplett post till en isolerad temporär katalog;
filinnehåll, filrättigheter, filernas tidsstämplar och länkar matchade
originalet. Fullständiga snapshot-ID:n, ursprungssökvägar och
inventeringshashar finns i `RESTIC-VERIFIERING.json`.

| Bevarad post | Drive-ID (prefix) | Dropbox-ID (prefix) | Kontroll |
| --- | --- | --- | --- |
| D-backup `2026-12-07T09-16-55-968Z` (redaktionell) | `b95460042c93` | `d72bd2ddb011` | Full återläsning matchar |
| D-backup `2026-12-07T09-52-46-891Z` (operativ) | `d68994f6badc` | `38c5f59515f8` | Full återläsning matchar |
| D-backup `2026-12-07T11-49-19-707Z` (operativ) | `276cab05f1ae` | `96bf44a86d93` | Full återläsning matchar |
| Hela privata D-`.local` | `dfe1825173ee` | `715e69214376` | Full återläsning matchar |
| Hela privata i18n-`.local` | `39041ea9a2fb` | `a9106f36463e` | Full återläsning matchar |
| Konsistent dump av `matrik_d_test` | `ce81f4859c08` | `7b26e98b4d4d` | Full återläsning matchar |

De tre äldre D-backupperna var egna historiska tillstånd. Deras komprimerade
filer klarade `gzip -t`; databaserna återställdes i tillfälliga PostgreSQL-
databaser och konton räknades mot manifesten. Ursprungliga backupklasser och
manifesttider finns i `INVENTERING.md`; manifestens millisekunder ligger
kvar i snapshots även om Restics metadata har sekundprecision. Den separata
testdatabasen dumpades med `pg_dump -Fc`, återställdes i en tillfällig
databas och gav 413 konton. Dumpen återlästes också från båda leverantörerna
med samma SHA-256. Den privata temporära dumpen på Lenovard har därefter
tagits bort.

Dropbox fullständiga `restic check --read-data` slutfördes med exitkod 0:
59 snapshots och 576 datapaket kontrollerades utan fel. Ett föräldralöst lås
från den tidigare avbrutna processen togs bort efter att dess PID visats
saknas. Restic noterade 64 extra, icke-kritiska repositoryobjekt; ingen
`prune` eller annan extern gallring utfördes. Loggslutet finns i
`DROPBOX-CHECK.json`.

## Återskapningsbara delar och undantag

Git-grenarna är rena, synkade med origin och finns kvar vid angivna
revisioner. D-arbetskopians `.env` var byteidentisk med en fil i den
säkerhetskopierade privata `.local`-katalogen. `node_modules` och `dist` är
återskapningsbara. i18n-modellen är både privat säkerhetskopierad och
identifierad som en pinad Hugging Face-revision. Dess källa, SHA-256,
**CC BY-NC 4.0**-licens och nedladdningssteg, liksom exakta versioner och
byggsteg för llama.cpp och Pythonmiljön, finns i `MODELL-OCH-DOCKER.md`.
Licensen tillåter inte kommersiellt bruk.

Containern `matrik-d-test-pg` och den anonyma volymen
`3c81ed0d29964e890f157958e27809a0a120b520612a5227de598816373886e5`
finns kvar. Volymen upptog cirka 145 224 KiB vid inventering och innehöll
elva databaser, även från andra uppgifter. De har inga bind-mounts till de
avvecklade arbetskopiorna och har inte raderats.

En avbruten första migreringskörning lämnade ett extra skyddat Drive-snapshot
`8707d67c4387c49bb31d7fd48f0a53e5d7c4dc52a02b878f2243f33676a1dd43`
med felaktig metadata-tidszon för den första D-punkten. Det är inte den
kanoniska återställningsreferensen ovan. Det har lämnats kvar, eftersom
extern gallring inte ingick i uppdraget.

## Driftstatus

`npm run prod:status` och `npm run prod:check` visar en aktiv, ren produktion
från `/home/oscar/projects/matrik-production` vid
`f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`. Produktionswebben och
`/api/status` svarade HTTP 200. `npm run dev:status` visar att den
beständiga utvecklingsmiljön kör med separat privat datakatalog och databas;
dess webb och API svarade. Båda gamla sökvägarna saknas nu i `git worktree
list`, medan deras grenar finns kvar. Inga undantag inträffade vid lokal
avveckling.
