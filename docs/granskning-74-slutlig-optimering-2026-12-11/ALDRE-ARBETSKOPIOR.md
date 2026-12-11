# Separata förslag: äldre arbetskopior

Granskade 2026-12-11. Ingen av dessa arbetskopior ingår i det nuvarande
raderingsgodkännandet; inga filer här har tagits bort.

| Sökväg | Allokerat | Git-läge | Privat innehåll | Beslut |
| --- | ---: | --- | --- | --- |
| `/home/oscar/.codex/worktrees/matrik-households-d/matrik` | 3 576 053 760 byte | Ren gren `codex/matrik-households-d`, synkad med origin, `1969f409c79f3c6bd9d58aeb8844a64f6775b76a` | `.local` 3 108 753 408 byte; tre kompletta lokala D-backupper från 2026-12-07 cirka 2,45 GB samt cirka 626 MB publicerade bilder. En separat `matrik-d-test-pg`-container finns. | Behåll. De tre backuperna och den lokala databasen saknar individuell verifierad extern motsvarighet i denna granskning. Inventera och återställningsprova dem innan en separat raderingsbegäran. |
| `/home/oscar/projects/matrik-i18n-pwa` | 1 274 159 104 byte | Ren gren `codex/matrik-i18n-pwa`, synkad med origin, `8071984f38e4da3c332226db6e0466d63d62150a` | `.local` 1 270 112 256 byte: språkmodell cirka 631 MB (modellfil 619 704 329 byte), `llama.cpp` cirka 394 MB och Pythonmiljö cirka 216 MB. | Behåll. Verifiera modellens exakta källa, licens och reproducerbarhet innan dess privata data tas bort. Kod kan hämtas från Git, men Git innehåller inte modellen eller miljön. |

Ingen aktiv Matrik-process hade arbetskatalog i dessa två arbetskopior vid
granskningen. Den aktiva beständiga utvecklingsmiljön är i stället
`~/.matrik-development`. Storlekarna ovan är **separata möjliga framtida
besparingar**, inte en del av den nu godkända frigörelsen. Docker-volymer
redovisas inte som extra frigörbart utrymme eftersom de inte har mätts som
unika block och kan innehålla testdatabasdata.
