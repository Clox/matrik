# Matrik #74 – aktiverad permanent backup, 2026-12-10

## Driftstatus

Den nya infrastrukturen är aktiverad i produktion på revision `02bac31bc2e5c34a751f62b18f541fa8a8c1d11f`. Produktionsarbetskopian `/home/oscar/projects/matrik-production` är ren och Matrik-tjänsten aktiv. Befintliga dagliga och veckovisa timrar använder nu den gemensamma lokala exporten och oberoende uppladdning till Google Drive och Dropbox. Samtliga åtta backuprelaterade timrar är aktiva och aktiverade. De tidigare automatiska tjänsternas `ExecStart` har ersatts via versionshanterade drop-ins; inget parallellt gammalt flöde körs. Den aktuella journalrefererade rollbackpunkten ligger kvar på `/home/oscar/.local/share/matrik-production-backups/2026-12-10T19-12-45-041Z`.

## Verifierade körningar

| Typ | Lokal punkt | Google Drive-ID | Dropbox-ID | Resultat |
| --- | --- | --- | --- | --- |
| Daglig operativ | `/home/oscar/.local/share/matrik-production-backups/2026-12-10T19-24-14-101Z` | `855ffdee92a0265142b3f5f49fb387d5106665efb5137de94988f23a4b4c71e7` | `19b8636649652e603da09b39e389067075d3b50ee6bd6acf6050f07842f32a53` | Båda externa kopiorna återlästa och PostgreSQL-verifierade; inga väntande mål. |
| Veckovis komplett redaktionell | `/home/oscar/.local/share/matrik-production-backups/2026-12-10T20-03-25-306Z` | `de63153f8b9025e57ad004e1bb0c3c6b23a6752a0beda389062e54cd311a14b5` | `8edc94cee8385ef5e3a80d121ba0f6735ad92d4dca995ac31986f53429c97397` | Båda externa kopiorna återlästa och PostgreSQL-verifierade; inga väntande mål. |
| Skyddad driftsättningspunkt | `/home/oscar/.local/share/matrik-production-backups/2026-12-10T19-12-45-041Z` | `064ef98731b6115e6ace69b3e94b06424eac70e8aa6a747c7406e715e609b3ba` | `b706693a86292348e18cf924d58539ddbd4604045c94ac7142bf26178d58ebbc` | Skyddad hos båda, återläst och PostgreSQL-verifierad; journalreferensen bevarad. |

`restic check --read-data` lyckades för båda repositoryn. Den separata automatiska återställningstjänsten återställde en komplett punkt från vardera leverantören till isolerad PostgreSQL. Återförsökstjänsten fann inga väntande mål; monitorn rapporterade `ok` utan problem. Alla åtta tjänster har `Result=success`. Lokala ofullständiga arbetskataloger saknas efter körningen. Ledigt utrymme efter verifiering var cirka 26 GB.

`npm run test:full` kördes med 199 godkända, 0 överhoppade och 0 misslyckade tester, inklusive Linux/PostgreSQL-delarna. `npm run build` lyckades. Åtta riktade Python-tester passerade, inklusive skydd mot radering före aktiveringsstämpeln och avisering bara en gång per olöst fel. `systemd-analyze verify` passerade. Produktionsflödet körde även full test och bygge före kodbyte.

## Retention och skydd

Kalenderretentionen 14 dagliga, 8 veckovisa, 12 månatliga och 2 årliga punkter per klass och repository är aktiverad. En ny torrkörning gjordes före första verkliga tillämpningen. Två oskyddade ordinarie snapshot per leverantör glömdes; `prune` kördes inte. Alla 41 ursprungligen kopierade `historical`-punkter finns kvar i båda repositoryn, liksom skyddade driftsättningspunkter. En efterföljande torrkörning gav tom raderingsplan för båda målen. Repositoryn innehöll då 47 Drive-snapshot och 48 Dropbox-snapshot. De 64 tidigare extra Dropbox-objekten har inte prunats. Lokal automatisk gallring fann inga berättigade punkter och tog inte bort något. Den är begränsad till nya punkter efter privat aktiveringsstämpel med verifierad kopia hos båda leverantörerna; den berör inte de historiska kandidaterna.

## Exakt lokal raderingsbilaga och kvarstående beslut

Bilagan [RADERINGSKANDIDATER.md](RADERINGSKANDIDATER.md) innehåller samtliga 31 ursprungligt granskade objekt med exakt sökväg, filbyte, externa snapshot-ID:n, verifieringsresultat och rekommendation. Två äldre redaktionella kataloger i listan saknas redan lokalt; orsaken är ännu inte verifierad. Deras skyddade externa kopior finns kvar. Av 31 objekt finns 29 lokalt, varav 27 återstår som kandidater i första etappen. De upptar cirka **41,48 GB allokerat diskutrymme**. Den tidigare uppskattningen 43,96 GB gäller inte längre dessa sökvägar. Ingen av de 27 har raderats inom aktiveringen. Första bevarade driftsättningspunkten, aktuell rollbackpunkt, senaste operativa och kompletta redaktionella backup samt gamla `.local` behålls. Gamla `.local` kan efter separat bedömning möjligen frigöra ytterligare cirka 11,58 GB.

**Kvarstående beslut:** Oscar behöver uttryckligen godkänna den uppdaterade exakta listan innan de 27 lokala kandidaterna raderas. Orsaken till de två redan saknade katalogerna bör utredas. Det lokala taket är 30 GiB och kan stoppa framtida export om de skyddade äldre punkterna fortsätter fylla disken. Historiska externa punkter och framtida driftsättningsskydd kräver ett separat bevarandebeslut; ingen historisk extern gallring eller särskild Dropbox-prune har gjorts.

Drift och återställning efter total datorförlust dokumenteras i [backupinfrastruktur.md](../backupinfrastruktur.md). Återställningskitet för båda leverantörerna är bekräftat av Oscar i Bitwarden utanför Lenovard. Quire-statusarna har inte ändrats.
