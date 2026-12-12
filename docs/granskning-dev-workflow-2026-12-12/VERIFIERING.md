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

## Uppföljning: DEV-inloggning och PWA på Android

- Telefonens Chrome öppnar rätt adress, `https://lenovard.tailc13527.ts.net:8444/`, över Tailscale. Den visar DEV-raden och DEV-inloggningssidan. Telefonen är nu utloggad ur Matrik DEV; Tailscale är fortfarande inloggat. Tailscale-åtkomst och Matrik-konto är två separata inloggningar.
- DEV-kontot är syntetiskt. E-postadressen för administratörstestet är `admin@matrik.test`; lösenordet finns endast i den privata filen `~/.matrik-development/test-accounts.json` med läge `0600`. Kontot och lösenordet ska inte användas i PROD. Ingen lösenordshemlighet kopierades hit.
- Chrome på Android är version `143.0.7499.146`. Manifestet parsas utan fel, och Chrome rapporterar inga installability-fel. Den inbyggda Chrome-dialogen visar namnet **Matrik DEV**. Efter godkännande stannar sidan dock kvar i fliken; appen öppnas inte automatiskt.
- Efter omladdning rapporterade `navigator.getInstalledRelatedApps()` ingen installerad DEV-app, och Androids applista visade ingen separat **Matrik DEV**-ikon. Den befintliga hemskärmsikonen **Matrik** går till PROD och ska inte användas för DEV-test. Därför räknas PWA-installationen ännu inte som verifierad, trots att Chrome visade och tog emot installationsvalet.
- Manifestet behåller den befintliga identiteten `/` på DEV-origin och självassocierar nu med den separata DEV-manifest-URL:en; installationskontrollen använder manifestlänken från aktuell sida och relationens ID får aktuell origin. Bekräftelsetexten säger nu att Chrome stänger dialogen utan att öppna appen och vad användaren kan prova om ikonen saknas.
- Google publicerade Chrome 159 för Android den 8 december 2026 och en tidig 160-version den 9 december. Telefonens Chrome är alltså tydligt äldre än den senaste stabila publiceringen; uppdatering via Play Butik och ett nytt installationstest återstår. Detta är en möjlig förklaring, inte bevisad orsak ([Chrome 159](https://chromereleases.googleblog.com/2026/12/chrome-for-android-update_01806572868.html), [Chrome 160 tidig utrullning](https://chromereleases.googleblog.com/2026/12/chrome-for-android-update_0928879914.html)).
- Skärmbilden `android-dev-login.png` visar det aktuella läget på telefonen: DEV-inloggningssida och korrekt HTTPS-adress. Mått: 1240 × 2772.
- Riktade tester för DEV-manifest/installationskontroll: 6 godkända. `npm run build` lyckades med samma befintliga varning om ett JS-paket på cirka 959 kB. Produktionsstatus kontrollerades igen: revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`, inga ändrade filer i produktionskatalogen.
- Uppföljningsrättelsen pushades som `c161020` till `origin/codex/matrik-backup-infrastructure`. DEV-tjänsten startades om efter committen; `dev:status` bekräftade att både arbetskopian och aktiva tjänsten kör `c16102057f90a64a9daadbae4164cdaf27a78d8f`, med DEV-databasen frisk. Produktionsrevisionen är fortsatt densamma.
- Ingen produktionsåtgärd eller produktionsdatabasändring gjordes.
