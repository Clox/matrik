# Matrik – inventering av två äldre arbetskopior

## Git och beroenden

`/home/oscar/.codex/worktrees/matrik-households-d/matrik` är en ren Git-worktree
på `codex/matrik-households-d` vid
`1969f409c79f3c6bd9d58aeb8844a64f6775b76a`, synkad med origin.
Allokerat före avveckling: 3 576 053 760 byte. Ignorerade filer utanför
`.local` är `node_modules/`, `dist/` och en `.env`; den sistnämnda har exakt
samma SHA-256 och filrättigheter som kopian i
`.local/migration-source-2026-12-07-1239/.env`. Övriga unika privata data
ligger under `.local`.

`/home/oscar/projects/matrik-i18n-pwa` är en ren Git-worktree på
`codex/matrik-i18n-pwa` vid
`8071984f38e4da3c332226db6e0466d63d62150a`, synkad med origin.
Allokerat före avveckling: 1 274 159 104 byte. Den enda ignorerade privata
katalogen är `.local`; `dist/` är återskapningsbar byggutdata. Båda
Git-grenarna ska bevaras efter att arbetskopiorna tagits bort.

Inga systemd-enheter eller Docker-bindmounts refererar till någon av dessa
arbetskopior. Inga Matrik-app-processer använde dem vid inventeringen.
Aktiv produktion kör separat från `/home/oscar/projects/matrik-production`;
beständig utvecklingsmiljö använder `~/.matrik-development`.

## Tre äldre D-backupper

Alla tre ligger under
`/home/oscar/.codex/worktrees/matrik-households-d/matrik/.local/backups/complete/`.
Varje `files.tar.gz` klarade `gzip -t` och innehåller 224 tar-poster.
Databasdumparna återställdes i tre separata tillfälliga PostgreSQL-databaser;
antalet konton överensstämde med respektive manifest. Testdatabaserna togs
bort efter kontrollen. De tre arkiven har skilda databasdump- och
arkivcontainerhashar. Ingen av deras exakta `source:`-taggar fanns sedan
tidigare i Drive eller Dropbox. Databasdumparna i de två senare externt
migrerade D-migrationspunkterna har dessutom SHA-256
`790f39b26729348a56bad8ee4d47bfda189f875eb6f8c5740ba4cb283594daa8`
respektive `ab7b3b9763e49cfee9e95c07d300e9555da69e1d98b86dc273bab56eb038b855`,
alltså olika hash än alla tre äldre dumparna. De äldre punkterna behandlas
därför som egna historiska tillstånd och bevaras i båda repositoryn.

| Ursprunglig katalog | Klass | Manifesttid UTC | Konton | Dumpens SHA-256 | `files.tar.gz` SHA-256 |
| --- | --- | --- | ---: | --- | --- |
| `2026-12-07T09-16-55-968Z` | redaktionell | 2026-12-07 09:21:03.927 | 13 | `58ea928343288da25d5509c7feb8f7d8158eb876877d4bf6cf768745217c1c83` | `38cb6d1a1c23603194812c765c37bb4b5bca2b0547cbd12582e9d3a28c31d741` |
| `2026-12-07T09-52-46-891Z` | operativ | 2026-12-07 09:53:12.684 | 57 | `dec706805006a345af0a875ecf9581c050e2240fb9cf239c706bf6efa67b8092` | `86d0afb17f6e50f56597b3ae2f89058e564d0bc60872e0d7856e5f3fd392213c` |
| `2026-12-07T11-49-19-707Z` | operativ | 2026-12-07 11:49:52.355 | 57 | `a6d5f3c61686707ce54f92f6a3082e87b43e335d30114a6d9979bb3181adef87` | `b925b4472fca9b04af8ab6a46b66bc8f91f48bd26933da6308265591ec353e55` |

Restic kan lagra snapshot-tid med sekundprecision; manifestens exakta
millisekundvärden bevaras i filerna och i `RESTIC-VERIFIERING.json`.
En avbruten första migreringskörning skapade dessutom ett extra, skyddat
Google Drive-snapshot `8707d67c4387c49bb31d7fd48f0a53e5d7c4dc52a02b878f2243f33676a1dd43`
för den första D-punkten med felaktig metadata-tidszon. Det är inte den
verifierade referenspunkten i ID-listan och har lämnats orört; ingen extern
gallring ingick i uppdraget.
`.local` innehåller även äldre migrations- och autentiseringsfiler. Deras
värden har inte skrivits i Git eller granskningsrapporter. Den lokala
publicerade bildkatalogen överlappar till stor del den tidigare migrerade
Matrik-historiken, men hela den gamla `.local`-katalogen bevaras filvis för
att täcka eventuella unika filer och metadata.

## Modell och testdatabas

Källor, exakta versioner, licenser, reproduktionssteg och den separata
Docker-resursen beskrivs i `MODELL-OCH-DOCKER.md`.
