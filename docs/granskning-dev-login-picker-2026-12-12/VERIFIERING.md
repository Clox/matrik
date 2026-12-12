# Granskning av DEV-kontoväljaren

## Ändring

DEV-inloggningen har en väljare för de två befintliga syntetiska kontona: Testadministratör och Testmedlem. Valet skickar en inloggningsbegäran direkt och leder vidare efter att en vanlig DEV-session skapats. Väljaren visas enbart i inloggningsläget, när både Vite och API:t identifierar en utvecklingsmiljö.

API-routen monteras bara när `MATRIK_ENVIRONMENT=development` och `MATRIK_DEV_HOME` finns. Före inloggning kontrolleras att anslutningen är till databasen `matrik_dev` via rollen `matrik_dev_app`, och att det valda kontot är aktivt, verifierat, markerat som testkonto och har den förväntade rollen. Inloggningsförsök begränsas av samma IP-baserade spärr som övriga inloggningar.

## Kontroller

- `node --check server/index.js` passerade.
- `data/i18n/ui-es.json` kunde parsas som giltig JSON.
- `git diff --check` passerade.
- DEV:s Vite-logg visade HMR-uppdateringar för `AuthPanel.jsx` och `style.css`. API:ts watch-process startade om efter serverändringen. `matrik-dev.service`, DEV-webb/API och den separata utvecklingsdatabasen var aktiva.
- Inloggningssidan granskades visuellt i desktop-Chrome och Chrome på Android via DEV:s Tailscale-HTTPS-adress. Skärmbilderna är `desktop-dev-login.png` (2880 × 2200) och `android-dev-login.png` (1240 × 2772).
- Ingen automatiserad testsvit kördes och inget konto valdes i UI:t; själva skapandet av session via väljaren är därför inte end-to-end-verifierat i den här granskningen.
- `npm run prod:status` visade att PROD fortfarande använder `/home/oscar/projects/matrik-production` på revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`, med noll ändrade filer i produktionskatalogen.

## Åtkomst

DEV fortsätter att nås på `https://lenovard.tailc13527.ts.net:8444/` via Tailscale. Ingen DNS-, nätverks- eller produktionskonfiguration ändrades. Alla tailnet-enheter som får nå DEV kan välja Testadministratör; begränsa därför tailnetet till dina egna enheter.
