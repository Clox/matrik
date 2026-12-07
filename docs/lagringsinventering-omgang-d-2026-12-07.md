# Lagringsinventering före produktionsmigrering, 2026-12-07

Ingen fil har raderats eller flyttats under denna inventering. Mätningarna avser den äldre installationen i `/home/oscar/projects/matrik` och den isolerade D-testkopian i `/home/oscar/.codex/worktrees/matrik-households-d/matrik`.

## Äldre `.local`

Hela katalogen är 11 582 000 271 byte (cirka 11,58 GB eller 10,79 GiB), med 4 681 filer. De största delarna är:

| Innehåll | Storlek, ungefär | Bedömning |
| --- | ---: | --- |
| `tarot-implementation/` | 3,80 GB | Tryckexporter, kortbilder och provbilder; flera identiska exportkopior. |
| `print/` | 2,13 GB | Tryckpaket, PDF, PNG och äldre paketkopior. |
| `card-review-v1/` | 1,17 GB | Bildkort, förhandsvisningar och arbetsmaterial. |
| `image-cache/` | 0,655 GB | Serverns bearbetade bildcache; kan genereras igen från tillgängliga originalbilder. |
| `images/` | 0,214 GB | Redaktionella bildutkast; exakt återskapning är inte verifierad. |
| Övriga design-, foto-, import- och granskningsmappar samt små driftfiler | 3,61 GB | Blandat arbetsmaterial. En del är genererade provfiler, men inte allt är bevisat återskapningsbart. |

Filerna är till övervägande del bilder: cirka 9,25 GiB PNG, 0,61 GiB binär bildcache, 0,35 GiB PDF och 0,22 GiB SVG. Den faktiska gamla planeringskällan `.local/meal-plan.json` är 111 314 byte. `.local/token.json` är 1 615 byte och `.local/sessions.json` 388 byte; `.env` ligger utanför `.local` och är 386 byte. `catalog-full.json` är en äldre lokal katalogkopia på 526 439 byte. De redaktionella originalen finns i Google Sheets/Drive och ska exporteras separat i full backup. Bildutkasten och övrigt arbetsmaterial ska inte behandlas som säkert återskapningsbara utan särskild granskning.

Tidigare backupfiler **inne i den äldre** `.local` är små i förhållande till helheten: `.local/backups/` cirka 0,18 MB, `import/backups/` cirka 10,3 MB, `m039-reassignment/backup/` cirka 42,5 MB och ett äldre `print/.../package-backup/` cirka 21,7 MB. De tre sistnämnda ingår redan i mappraderna ovan.

## Separat D-testkopias `.local`

Den publicerade katalogen ligger här, inte i den äldre `.local`: `published/` är cirka 625 MB, varav bildfilerna står för nästan allt. Denna kopia behövs för att publicerade recept och bilder ska fungera vid redaktionellt Google-avbrott. Testkopians `image-cache/` är cirka 25 MB. Tre redan verifierade testbackuper upptar sammanlagt cirka 2,45 GB på **samma rotfilsystem**: en full backup med Google-export cirka 1,23 GB och två operativa backupkataloger cirka 0,61 GB vardera. De är inte del av de 11,58 GB ovan.

## Komprimering och ledigt utrymme

En fullständig, vanlig `tar`-ström av den äldre `.local` komprimerades med `zstd -3 -T2` direkt till en byte-räknare, utan att arkivet skrevs till disk. Resultatet var **11 274 309 821 byte**, cirka 11,27 GB (10,50 GiB). Vinsten är bara cirka 0,31 GB (2,7 %). En separat SHA-256-genomgång visade cirka 3,92 GiB identiska filkopior; ett särskilt innehållsdeduplicerande format skulle kunna bli mindre, men har inte byggts eller återställningsprovats och är därför inte backupvägen för produktionsbytet.

Det enda monterade beständiga filsystemet med plats för data är `/` på `/dev/sda6`, med cirka 6,1 GB ledigt. EFI-partitionen har cirka 0,5 GB ledigt och är inte lämplig som backupmål. Testkopian och den gamla installationen ligger på samma rotfilsystem. En 74,4 GB NTFS-partition på **samma fysiska disk** är inte monterad; en tidigare skrivskyddad kontroll visade cirka 6,8 GB ledigt, vilket också är för lite. Ingen annan monterad extern eller separat datadisk finns. `/dev/sdb` rapporterar 0 byte.

En separat, fullständig kopia av hela äldre `.local` kräver därmed annat lagringsutrymme. Minst 15 GB ledigt räcker för arkivet och enklare verifiering; 20 GB eller mer ger marginal för även en färsk komplett D-backup och återställningsprov. Den redan verifierade D-testbackupen ersätter inte en separat kopia av hela äldre `.local`. Produktionsmigreringen ska vänta tills lagringsplatsen har valts och backupen har tagits och verifierats.
