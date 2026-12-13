# Avslutande driftkontroll – 2026-12-13

- Backupfelet berodde på en fast, `--rm`-hanterad PostgreSQL-testcontainer som
  försvann vid Docker-omstart. Backupkoden skapar nu unika, isolerade
  testcontainrar, låser samtidiga körningar och återanvänder endast snapshots
  vars manifest, filer och databas verifieras.
- Väntande operativ och redaktionell backup har verifierats och återanvänts hos
  både Google Drive och Dropbox. Ingen backup raderades eller laddades upp på
  nytt. `npm run prod:check` passerar efter att produktionshotfixen införlivats.
- Produktionsappen kör `fb306f5ed5c16dfd59a776909ce0c334895100e9`. Appen har inte
  driftsatts eller rullats tillbaka. Produktionswebb och API svarar 200,
  PostgreSQL-containern är frisk och `SELECT 1` lyckas. Ingen väntande backup,
  driftprocess eller driftlås finns kvar.
- DEV:s fullständiga slutrevision är den revision som visas av
  `git rev-parse HEAD`. Efter sista committen kördes `npm run release:verify`
  för exakt den revisionen; verifieringsunderlag och artefakt finns privat i
  `.local/verified-releases/`. Ändra inte revisionen utan ny verifiering.
- ChatGPT Desktop uppdaterades inte: installerad `26.917.71314` är markerad som
  `hold`; paketkällan erbjuder `26.1209.41427`. Uppdatering kräver Oscars
  administratörsautentisering. Kör därefter:

  ```bash
  sudo apt-get install --only-upgrade --allow-change-held-packages chatgpt=26.1209.41427
  ```

  Starta om ChatGPT Desktop efteråt.

Nästa Codex-tråd börjar med
[`HANDOFF.md`](HANDOFF.md). Ändra inte Quire-statusar. Ingen verklig
produktionssättning eller rollback har genomförts.
