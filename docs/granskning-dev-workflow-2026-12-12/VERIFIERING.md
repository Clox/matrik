# Verifiering av Matrik DEV-flöde — 2026-12-12

## Miljö och skydd

- Utvecklingsbranch: `codex/matrik-backup-infrastructure`, arbetskopia `/home/oscar/projects/matrik`, HEAD `1a1aa0ef421132c2df8422ae1ef92a31d078b90a` före dessa ocommittade ändringar.
- Produktion: `/home/oscar/projects/matrik-production`, aktiv revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`.
- `matrik.service` och `matrik-dev.service` var båda aktiva och aktiverade. Systemd-linger är på.
- DEV:s tjänst använder Vite `127.0.0.1:5184`, API `127.0.0.1:4184`, PostgreSQL `127.0.0.1:55434` (`matrik_dev`, `matrik_dev_app`) och Mailpit `127.0.0.1:1026/8026`.
- PROD:s PostgreSQL använder separat loopback-port `55433`. DEV-konfigurationen sätter utvecklingsdatabas och rensar ärvda `MATRIK_*`/Google-variabler.
- DEV-systemd-enheten använder `InaccessiblePaths=/home/oscar/projects/matrik-production`. Ett separat systemd-körprov med samma spärr kunde inte traversera produktionskatalogen. `npm run dev:start` använder den installerade tjänsten på denna Linuxdator.
- Tjänsterna kör dock under samma Linux-konto. Spärren isolerar DEV-tjänstens åtkomst till produktionsarbetskatalogen; det är inte en fullständig säkerhetsgräns mot avsiktligt skadlig kod som körs med samma konto.

## Åtkomst och gränssnitt

- DEV: `https://lenovard.tailc13527.ts.net:8444/` via Tailscale Serve, tailnet-only till `127.0.0.1:5184`. Produktionsrouten på 8443 ändrades inte.
- `https://matrik.se/` är PROD. `dev.matrik.se` har inte konfigurerats och ingen extern DNS ändrades.
- DEV-sidan laddades via HTTPS. `/api/status`, Vite-roten, DEV-manifestet och DEV-service-workern svarade som väntat.
- Den bifogade PNG-skärmbilden visar den fasta orange DEV-raden, länken till PROD och installationsnamnet **Matrik DEV**. Bilden är `dev-browser.png` (871 × 1282).
- Favicon och separata 192/512-ikoner byggs från Matrik-ikonen med orange DEV-märkning. DEV-manifestet, worker-URL, Cache Storage-prefix och IndexedDB-namn skiljer sig från PROD. Produktionsbygget behåller standardmanifest och Matrik-identitet.
- Tailscale Android 1.106.5 installerades från Tailscales officiella stabila APK-paket efter att Google Play Butik kraschat på telefonen. APK:ns SHA-256 jämfördes med kontrollsumman från samma officiella paketserver. Den manuella APK-installationen uppdateras inte automatiskt; Google Play rekommenderas när det fungerar igen ([Tailscale stabila paket](https://dl.tailscale.com/stable/), [Android-installation](https://tailscale.com/docs/install/android)).
- Användaren slutförde Tailscale-inloggningen på telefonen. Värdens `tailscale status` visade ADB-telefonen som aktiv peer `oneplus-nord-3-5g`, direktansluten från `192.168.68.100:53343`.
- Chrome öppnade `https://lenovard.tailc13527.ts.net:8444/` direkt över HTTPS utan USB-portvidarebefordran. UI-trädet visade **Matrik DEV**, den orange DEV-raden och **Till PROD**. `adb reverse --list` var tom.
- Chrome visade installationsdialogen med PWA-namnet **Matrik DEV**. Installationen godkändes och appens installationsknapp doldes efteråt. En separat start från hemskärmens ikon verifierades inte.
- Kameratillstånd beviljades för DEV-originens besök. Androids kameratjänst visade Chrome som aktiv klient i skannervyn. Efter att skannern stängdes med Androids bakåtknapp fanns ingen aktiv kameraklient kvar.
- En syntetisk PNG med QR-innehållet `M001` valdes via Androids filväljare. Skannern avkodade koden och öppnade DEV-receptet M001; ingen måltidsplan ändrades. Själva QR-avläsningen med livekamerabilden framför en fysisk QR-kod verifierades inte. Det första försöket öppnade Google Foto; det stängdes utan att någon privat bild öppnades.

## Koduppdateringar och kontroller

- Vite HMR observerades efter en tillfällig CSS-ändring som återställdes.
- Node `--watch` startade om DEV-API:t efter en serverfiländring; API:t svarade igen efter omstart.
- `src/CardScanner.jsx` lossar nu videons `srcObject` och stoppar samtliga strömmens spår när skannern avmonteras. På Android öppnades kameran, skannervyn stängdes och kameratjänsten rapporterade därefter ingen aktiv klient.
- `npm run test:full`: 202 tester godkända, 0 fel.
- `npm run build`: lyckades efter ändringen. Vite rapporterade den befintliga varningen om ett JS-chunk på cirka 959 kB.
- `git diff --check`: inga whitespace-fel.
- `npm run prod:check`: produktionens aktiva revision var fortsatt `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`, inga ändrade filer i produktionskatalogen och inga nya/ändrade migrationsfiler.
- Ingen produktionsdriftsättning, rollback eller backupgallring kördes. DEV-ändringarna commitades och pushades till `origin/codex/matrik-backup-infrastructure`; repoets dokumenterade Git-flöde har ingen automatisk driftsättning på push.

## Kvar

- Bekräfta vid behov en QR-avläsning med livekameran riktad mot ett fysiskt kort, starta den installerade PWA:n separat från hemskärmens ikon och prova offline-start på mobilen. HTTPS, kameratillstånd, kameraöppning, kamerastängning och QR-avkodning från en syntetisk bild är verifierade.
- Länken från PROD till DEV finns i källkoden och visas bara för systemadministratörer, men saknas i den aktiva produktionsrevisionen tills en separat uttryckligen godkänd publicering gör koden live.
- Möjligheten att exportera, sanera och importera ett begränsat produktionsdataset är endast dokumenterad som framtida arbete; inget sådant flöde implementerades.
