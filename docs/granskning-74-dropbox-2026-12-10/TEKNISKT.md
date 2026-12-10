# Matrik #74 – oberoende Dropbox-kopia, verifiering 2026-12-10

## Läget före migreringen

Utvecklingsgrenen var `codex/matrik-backup-infrastructure` @ `66829ac`, ren och synkad med origin. Den aktiva användartjänsten körde `/home/oscar/projects/matrik-production` @ `c9269b7`; den revisionen är en förfader till utvecklingsgrenen. Den aktuella driftsättningsjournalen refererar alltjämt `/home/oscar/.local/share/matrik-production-backups/2026-12-10T11-11-31-258Z` och katalogen finns kvar. Vid start fanns cirka 37 GB ledigt lokalt.

Oscar bekräftade att uppdaterat ”Matrik Recovery Kit” med båda repositoryn, deras skilda Restic-lösenord och rclone-konfigurationer har sparats i Bitwarden och öppnats från en annan enhet. Den lokala privata kitfilen är 0600. Inga hemligheter ingår i denna rapport eller Git.

## Historisk migrering

`restic copy` kopierade alla 44 befintliga Drive-snapshot till det separata krypterade Dropbox-repositoryt `rclone:matrik-dropbox:Backups/Matrik/restic`. För vart och ett verifierades identisk tidpunkt, filtree, sökvägar och taggar mot Drive. Det omfattar 41 `historical` och tre `deployment`-märkta punkter; skyddstaggarna finns i båda repositoryn. [SNAPSHOT-MAPPING.md](/home/oscar/projects/matrik/docs/granskning-74-dropbox-2026-12-10/SNAPSHOT-MAPPING.md) innehåller samtliga fullständiga ID-par.

Första kopieringsprocessen avbröts med chatten innan något snapshot publicerades. Den startades om som fristående systemd-körning och avslutades med exit 0. Avbrottet lämnade två gamla Restic-lås som togs bort först efter kontroll att processen inte längre kördes. Dropbox `restic check` rapporterade 64 extra duplicerade objekt, bedömda som icke kritiska. Ingen `prune` eller annan destruktiv extern gallring har körts.

Den fullständiga Dropbox-kontrollen efter historikkopieringen verifierade 45 publicerade snapshot (44 kopierade + syntetiskt test), läste 399/399 datapack med `--read-data` och fann inga fel. Efter den aktuella kompletta punkten verifierade en ny full kontroll **46/46 snapshot och 401/401 datapack utan fel**.

## Aktuell komplett produktionspunkt

Den befintliga `matrik-editorial-backup.service` skapade och verifierade en extra komplett punkt utan konfigurationsändring: `/home/oscar/.local/share/matrik-production-backups/2026-12-10T17-39-02-724Z`, 1 233 159 819 filbyte. Manifestet innehåller redaktionellt underlag och 15 databasavtryck. Drive-ID är `5a29a7b8c446b7ccc2feb2a1603187aa2c64269090afbd35491a263e8ced5b6f`; Dropbox-ID är `d9a070b4a237d0e5cb54e91b31d7790fb88e8c979de49641b0352b2815d46887`. Ursprungligt manifest har samma SHA-256 `d3bbc08dac541fbf91d26657ae2bd58af022d2b2e4cb7f34ed9997271f2b1f64` och 524 filposter i båda.

Båda externa punkterna har återlästs fullständigt, filhashar jämförts och PostgreSQL-dumpen återställts i den isolerade containern `matrik-restore-test`. Dropbox-konfigurationen innehöll endast `matrik-dropbox:` och hade ingen åtkomst till Google Drive. Ett separat andra Dropbox-återställningsprov klarade samma kontroller.

## Kapacitet och testning

Mätt med `rclone size`: Drive-repositoryt 7 007 286 000 byte och Dropbox-repositoryt 8 144 168 398 byte efter den aktuella punkten. Skillnaden cirka 1,14 GB är förenlig med de extra objekt som den avbrutna kopieringen lämnade; exakt frigörbar mängd kräver senare granskad `prune`. Dropbox rapporterade därefter cirka 2,015 TB ledigt inom befintligt abonnemang. Ingen ny kostnad har införts.

`npm run test:full` kördes i den separata Linux/PostgreSQL-utvecklingsmiljön: **199 godkända, 0 överhoppade, 0 fel**. Detta omfattar de tidigare överhoppade databastesterna. Koden för tvåmålskörning och retention testades även separat i föregående revision. Inga produktionstimrar eller aktiv backupkonfiguration har ändrats.

## Raderingsbeslut och övergång

[RADERINGSKANDIDATER.md](/home/oscar/projects/matrik/docs/granskning-74-backup-2026-12-10/RADERINGSKANDIDATER.md) listar 31 granskade lokala objekt med exakt sökväg, filbyte och ID hos båda leverantörerna. Alla 31 finns kvar och storlekarna stämmer. Första etappen omfattar cirka 43,96 GB: 24 äldre produktionspunkter, två D-migrationspunkter och två källarkiv med checksummefil. Behåll journalens rollbackpunkt, senaste operativa punkt, nya kompletta redaktionella punkten, första driftsättningspunkten och gamla `.local` tills dess historiska hemligheter och kvarvarande beroenden är bedömda. `.local` kan senare ge ytterligare cirka 11,58 GB.

Inga lokala data har raderats; frigjort utrymme är ännu 0 GB. Migrerade historiska punkter är fortsatt skyddade av `historical`. Aktivering av automatisk tvåmålsbackup, verklig retention, lokal radering och eventuell städning av extra Dropbox-objekt kräver separata beslut. Quire-status har inte ändrats.
