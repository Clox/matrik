# Matrik #74 – slutlig lokal rensning och driftkontroll

## Resultat

Alla **27 uttryckligt godkända lokala objekt** raderades utan undantag: 22 äldre produktionsbackupper, två D-migrationsbackupper, `pre-etapper-2026-12-05.tgz`, `legacy-source.tar.zst` och dess checksummefil. [GODKAND-LISTA.json](GODKAND-LISTA.json) anger **varje exakt raderad sökväg, filbyte samt fullständigt Drive- och Dropbox-snapshot-ID**. [FORHANDS-KONTROLL.json](FORHANDS-KONTROLL.json) dokumenterar kontrollen per objekt; [RADERINGSRESULTAT.json](RADERINGSRESULTAT.json) visar 27 lyckade och 0 misslyckade raderingar. Inget annat lokalt objekt och inget externt snapshot raderades av rensningen.

| Mätning | Byte | Ungefär GB |
| --- | ---: | ---: |
| Ledigt före | 44 250 206 208 | 44,25 |
| Ledigt efter | 85 725 585 408 | 85,73 |
| Faktiskt frigjort | **41 475 379 200** | **41,48** |

Efteråt innehåller `/home/oscar/.local/share/matrik-production-backups` 8 615 824 015 filbyte (cirka 8,62 GB). Gamla `/home/oscar/projects/matrik/.local` finns kvar med 11 582 255 834 filbyte. Samtliga bevarade punkter, inklusive aktuell journalrefererad rollback på `/home/oscar/.local/share/matrik-production-backups/2026-12-10T19-12-45-041Z`, senaste operativa punkt `2026-12-10T19-24-14-101Z`, senaste kompletta redaktionella punkt `2026-12-10T20-03-25-306Z`, den första bevarade driftsättningspunkten och övriga skyddade driftsättningspunkter finns kvar.

## Avvikelsen med de två tidigare saknade katalogerna

Den tidigare produktionsrevisionen `c9269b7` anropade `pruneVerifiedBackups` efter varje lokal backup. Funktionen behöll de **åtta senaste redaktionella katalogerna**. Den 10 december skapade det äldre flödet ytterligare kompletta punkter och skulle enligt denna kod ta bort just `2026-12-09T11-08-59-771Z` och `2026-12-09T11-13-45-847Z` som de äldsta. Detta är den klart mest sannolika förklaringen utifrån kod och tidsföljd; journalen registrerade inte individuella borttagna sökvägar, så exakt händelse kan inte bevisas i efterhand. Båda katalogernas `historical`-märkta externa snapshot-ID:n finns fortfarande hos både Google Drive och Dropbox. Den nya lokala gallringen använder den privata aktiveringsstämpeln `2026-12-10T18-55-09-937Z` och kan inte välja dessa äldre punkter; torrkörning efter rensningen gav `eligible: []`.

## Förkontroll och drift

Den godkända listan jämfördes ordagrant med den tidigare granskade committen `acaa66d`. För samtliga 27 kontrollerades lokal storlek och manifestets filhashar eller källarkivets SHA-256, två skyddade externa snapshot-ID:n och att ingen produktionsjournal refererar objektet. Båda externa repositoryn passerade `restic check` före radering. Efteråt finns alla 27 externa motsvarigheter kvar med `historical`-tagg. Det fanns inga öppna filhandtag i kandidaterna vid förkontrollen.

Produktion kör revision `02bac31bc2e5c34a751f62b18f541fa8a8c1d11f`, är aktiv, har ren produktionsarbetskopia och `/api/status` svarar med `configured: true`. Alla åtta backuptimrar är aktiva; deras senaste tjänstekörningar visar `Result=success`. Monitorn rapporterar `ok` utan problem. Den automatiska lokala retentionens torrkörning väljer inga skyddade äldre punkter eller andra kandidater för närvarande. En testavisering från systemd levererades till Cinnamon/DBus-aviseringstjänsten med aviserings-ID och exitkod 0. Enhetstest visar att spärren mot upprepade aviseringar nollställs när felet försvinner, så ett senare nytt fel kan aviseras. Faktisk synlighet för Oscar på annan enhet är inte verifierad; skrivbordsavisering kräver aktiv grafisk session, medan journalen alltid registrerar fel.

Det lokala taket **30 GiB** behålls tills vidare. Aktuell backupförbrukning cirka 8,62 GB och ledigt utrymme cirka 85,73 GB ger marginal för nya kompletta punkter utan att låta backupkatalogen växa obegränsat. Följ upp taket och antalet skyddade driftsättningspunkter efter några schemalagda körningar.

## Fortsatt underhåll

Det återstår att besluta om äldre lokala punkter som uttryckligen behölls, särskilt gamla `.local` och skyddade driftsättningspunkter. Historiska externa snapshot och de 64 tidigare extra Dropbox-objekten har inte prunats. Quire-statusarna har inte ändrats.
