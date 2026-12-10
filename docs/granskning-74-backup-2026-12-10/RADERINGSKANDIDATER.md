# Raderingskandidater – ingen radering godkänd

Alla angivna storlekar är filbyte. Externa ID är fullständiga Restic-snapshot-ID i det krypterade Matrik-repositoryt på Google Drive. Varje historisk produktionspunkt har återlästs fullständigt, filerna har jämförts med SHA-256 och PostgreSQL-dumpen har återställts och jämförts med ursprungsmanifestets databasavtryck. Originalets manifest ligger med i snapshotet. `historical` skyddar punkterna från ordinarie retention. Lokala källor ligger kvar.

## 24 äldre produktionspunkter

För dessa äldre punkter finns inget aktuellt journalberoende. Rekommendationen är **lokal radering först efter separat godkännande av denna exakta lista**, bekräftad oberoende andra kopia för särskilt viktiga data och fortsatt bevarande av historiska externa punkter. Alla 24 har verifieringsresultatet **Restic check + full återläsning + filhash + databasåterställning godkänd**.

| Lokal sökväg | Filbyte | Backupklass | Externt snapshot-ID | Lokal rekommendation |
| --- | ---: | --- | --- | --- |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T14-26-04-452Z` | 608 267 889 | operational | `450a5983595cfdd1ccfd6346efa72e09f22cb45aa9deb647fbd77e5f4c72cd3d` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T14-52-20-880Z` | 608 267 892 | operational | `cec1334c58152af4a00e75e776c161945fc15142f6d3acb58365e95f8e416d1c` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T14-59-18-541Z` | 608 267 989 | operational | `d138af56d2930eb6f32928ff497fdc1cce39a898c48813ddf76caced61ba1de9` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T15-44-10-679Z` | 608 267 964 | operational | `100fe8d4492457d804d3f2e20771cfe8d626bae372901103d52d8837d65ac1ff` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T17-08-16-024Z` | 608 267 601 | operational | `eb094a720dcaf5199fe8f3ad3536eb0b4793da52b3b571330fc0caab48658445` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T17-30-19-369Z` | 608 268 288 | operational | `68f9bd8a2944e039fca8709907e63d833b3ff2f6b985e0ddd18296036e0d63fb` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T18-52-18-017Z` | 608 269 533 | operational | `51ad558ab9aaea7a2b000d193bb837c1d050aa32c8930e7ada99934e1614f1e0` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T19-06-01-680Z` | 608 272 642 | operational | `065a2858541ccb83ee671a7a211085e0145417270a675bb829924cdbb64d0a4e` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T20-09-51-065Z` | 608 275 715 | operational | `ae8d241b5e2b384551b118c031b75f7c357ff25d5d3de36e1fdb0143def0e398` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T23-00-41-117Z` | 608 274 990 | operational | `0c5008d17d9226894536a746ae02456087c4f0c82678eb080fd467b3d2b7266f` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T23-06-49-483Z` | 608 274 990 | operational | `e81a0edbacbf25f60118669c92afa02c67bd246ff94084c50f79067a8fc97e8a` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-07T23-09-45-173Z` | 608 274 990 | operational | `fbef205254ebd836426c8738ef7140b9b9d6155ef09ca27ad2f36e6a03c5ffb1` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-08T16-45-20-580Z` | 608 435 359 | operational | `e98b4c8ce43bf86806886c7d33731c7fa7af308471d8374f78a1809d29a437cb` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-08T19-47-37-857Z` | 608 445 793 | operational | `671a146932011763cfcb4cec554adc5023b5b4c923010f6068dd3320d122e7b2` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-08T23-01-05-537Z` | 608 445 793 | operational | `1f0889a87031baf8682cb6898802bcf272db938e22b39aa40f0316ec0de8f94a` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T10-11-55-744Z` | 608 446 624 | operational | `8106da0cb00a3ce7ba0b4a045f6bc326c9e386fdba98d34289f955426c399d56` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T11-08-59-771Z` | 1 233 136 033 | editorial | `08910e06ac6b311e7d6d2b1cc11085ef9a2aa48f9a1a9b8d71b8c7d30f58e3b1` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T11-13-45-847Z` | 1 233 136 387 | editorial | `e9ea6d55a768f553a24d13ffcd84ff0413eae871a6745f0d36e2fcfa49b9ee41` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T12-19-08-397Z` | 608 446 887 | operational | `52a5c6ce184f323ac951dda24946262ef3627054e676a0a66b843a70fcca4c7b` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T12-25-49-376Z` | 1 233 136 866 | editorial | `8a9935a7c251726d7eecaa77f2e10aecf2fd84956c0e1038a03fb6f2f9d43510` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T17-00-02-125Z` | 1 233 137 635 | editorial | `1951e3405a06e58101689fa05b6f180da8763a4981c8bc65ac31aaa09c34d9a5` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T19-23-24-059Z` | 1 233 137 682 | editorial | `d531fbf8aa433268aeb3a693ffbd39a0e1d56423bfcc55cc76c5d388f9a7c710` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T20-05-21-538Z` | 1 233 141 968 | editorial | `ee7d78c1dacd718e68e0695195ea426f082d4955de2f2650db9b4929abca6080` | Radera efter godkännande |
| `/home/oscar/.local/share/matrik-production-backups/2026-12-09T20-13-48-082Z` | 1 233 141 900 | editorial | `db416db96dbebaf2d514fa50a55a1fbedf7ef74a642966dcaea26f6c79378144` | Radera efter godkännande |

**Summa:** 18 973 439 410 byte.

## Övriga historiska källor

| Lokal sökväg | Filbyte | Externt snapshot-ID | Verifiering, beroende och rollback | Rekommendation |
| --- | ---: | --- | --- | --- |
| `/home/oscar/.local/share/matrik-migration-backup-2026-12-07/d-complete/2026-12-07T13-53-52-151Z` | 1 233 001 060 | `76b3e479ad4d6ee61493cfd1c81ada0ecd5122a3342a8237f50a706201579163` | Historisk D-migrationspunkt; filhash och databasåterställning godkända; inget aktuellt journalberoende. | Radera efter separat godkännande och andra kopia |
| `/home/oscar/.local/share/matrik-migration-backup-2026-12-07/d-complete/2026-12-07T14-13-21-505Z` | 1 233 001 024 | `81d91ccd100282a5c5e0bbeeca4b2ad8c43bda58b85434628af0049b3d8086de` | Historisk D-migrationspunkt; filhash och databasåterställning godkända; inget aktuellt journalberoende. | Radera efter separat godkännande och andra kopia |
| `/home/oscar/.local/share/matrik-production-backups/bevarade-forsta-driftsattningen/2026-12-09T10-05-59-669Z` | 1 233 135 861 | `a9af7c5ffce3e1397f0c3ad83405d82ad6b8edb171be81bf7f3fdfae5d33bd3c` | Första driftsättningspunkten; filhash och databasåterställning godkända; `deployment` och `historical` skyddar externt. Ingen aktuell journalreferens, men bevara lokalt tills äldre rollbackbehov uttryckligen avskrivits. | Bevara tills rollbackbeslut |
| `/home/oscar/projects/matrik-backups/pre-etapper-2026-12-05.tgz` | 11 220 627 563 | `a598ae96e26b64d437a20599c1b4ab4f47f7af57c16a893d360e62a79921342b` | 4 679 filer återlästa och hash-/metadatajämförda; ursprunglig arkivhash bevarad i krypterat manifest. Logiskt innehåll, inte byteidentisk arkivcontainer, kan återskapas. | Radera efter separat godkännande och andra kopia för unika data |
| `/home/oscar/.local/share/matrik-migration-backup-2026-12-07/legacy-source.tar.zst` | 11 274 310 192 | `9e940ab0a3b7b2a85f15abe9b581df4af044375af1d3bc4a47b16246d019e81d` | 4 682 filer återlästa och hash-/metadatajämförda; ursprunglig arkivhash bevarad i krypterat manifest. Logiskt innehåll kan återskapas. | Radera efter separat godkännande och andra kopia för unika data |
| `/home/oscar/.local/share/matrik-migration-backup-2026-12-07/legacy-source.tar.zst.sha256` | 148 | `9e940ab0a3b7b2a85f15abe9b581df4af044375af1d3bc4a47b16246d019e81d` | Kontrollsummans innehåll ingår i krypterat arkivmanifest och ursprunglig arkivhash är verifierad. | Radera tillsammans med arkivet efter godkännande |
| `/home/oscar/projects/matrik/.local` | 11 582 255 834 | `0b6f87ea99d50432878bff64e1e16cf37e92fb4bb6ab29f714f81847662b757c` | Historisk utvecklingskopia med unika filer och äldre autentiseringsdata. Restic check och full återläsning av 4 688 filer, filhash, mode och mtime godkända. Ingen aktuell produktions- eller utvecklingstjänst använder denna sökväg. | Bevara tills andra kopia av unikt innehåll är verifierad och hemligheternas bevarande/rotation har bedömts |

## Måste ligga kvar lokalt

- `/home/oscar/.local/share/matrik-production-backups/2026-12-10T11-11-31-258Z` – 1 233 142 785 byte. Aktuell driftsättningsjournal refererar exakt denna sökväg. Externa punkter `59111da3` och `5930a7d5` är återställda och verifierade. **Ingen lokal radering** medan journalen refererar punkten.
- `/home/oscar/.local/share/matrik-production-backups/2026-12-09T23-00-46-149Z` – 608 453 012 byte. Senaste operativa lokala punkt; extern punkt `84c4a21f` är återställd och verifierad. Behåll som aktuell lokal operativ backup tills en nyare verifierad punkt ersätter den.

## Frigörbar kapacitet och villkor

De 24 äldre produktionspunkterna, två D-backupperna, två arkiven och checksummefilen upptar omkring **43,96 GB allokerat diskutrymme** om den första driftsättningspunkten behålls lokalt. Med den första punkten blir det omkring **45,19 GB**. Den gamla `.local` kan efter separat kontroll ge ytterligare omkring **11,58 GB**, sammanlagt **56,77 GB**. Detta är framtida potential; **0 byte har raderats**. Varje radering kräver Oscars separata uttryckliga godkännande. Historiska externa punkter får inte omfattas av verklig gallring innan en särskild bevarandeplan har granskats.
