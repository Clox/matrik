# Matrik – uppgift 72, påbörjad

Jag skapade grenen `codex/persistent-dev-and-deploy` från utvecklingsrevision `a57b27f`. Produktionsrevision `680217e` verifierades i den separata katalogen `/home/oscar/projects/matrik-production`; produktionstjänsten är fortfarande aktiv där. Kodetappen är committad som `60ac13312b072b723d2e9692a2994cd903330c10`.

Den första etappen ger en beständig, isolerad lokal utvecklingsmiljö med PostgreSQL 17, Mailpit, två syntetiska konton och hushåll, exempelplan, katalogimport och separata fullständiga tester. Befintlig publicerad katalog importerades med 76 recept, 190 ingredienser och 218 originalbilder. En upprepad import hämtade 0 nya bildfiler. Lokal inloggning, katalogläsning och e-postfångst fungerade.

Kommandon: `dev:setup`, `dev:start`, `dev:stop`, `dev:status`, `dev:reset -- --plans`, `catalog:import`, `catalog:update`, `test:full`, `prod:status` och `prod:check`. Se [utvecklingsmanualen](../utvecklingsmiljo.md) och [tekniskt granskningsunderlag](TEKNISKT.md).

**Verifiering:** 192/192 Linux/PostgreSQL-tester, godkänt produktionsbygge, bevarad katalog efter felaktig import samt bevarade testdata efter omstart. Inga produktionsdata eller Quire-statusar ändrades. Android saknade ansluten enhet.

**Återstår:** komplett redaktionell export/import, återupptagbar fjärrhämtning och autentiserad uppdatering från matrik.se, praktiskt Windowsprov samt säkra `prod:deploy`/`prod:rollback` med backup, låsning och simulerad driftsättning. Ingen faktisk driftsättning har gjorts.
