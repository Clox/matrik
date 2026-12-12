Ja. Tailscale är installerat på den anslutna Androiden, och du slutförde inloggningen på telefonen. Telefonen är nu en aktiv Tailscale-peer.

## Verifierat på mobilen

- Chrome öppnade [Matrik DEV](https://lenovard.tailc13527.ts.net:8444/) direkt över HTTPS utan USB-portvidarebefordran. DEV-raden och länken **Till PROD** syntes.
- Chrome visade PWA-installationen med namnet **Matrik DEV**. Jag godkände installationen. En separat start från hemskärmens ikon och offline-start på mobilen är inte verifierade.
- Kameratillstånd beviljades. Kameran öppnades i QR-vyn och stängdes när vyn lämnades.
- En syntetisk QR-bild med `M001` avkodades och öppnade rätt DEV-recept utan att ändra måltidsplanen. En kod framför livekameran har inte provats.
- Jag stängde testets extra Chrome-flikar och tog bort den syntetiska QR-filen från telefonen.

Play Butik kraschade på telefonen, så jag installerade Tailscale 1.106.5 från [Tailscales officiella stabila paket](https://dl.tailscale.com/stable/) och verifierade SHA-256 mot paketserverns kontrollsumma. Den manuella APK-installationen uppdateras inte automatiskt; [Tailscales Android-guide](https://tailscale.com/docs/install/android) rekommenderar Play Butik när den fungerar.

Jag lade också till kamerastädning i [CardScanner.jsx](/home/oscar/projects/matrika/src/CardScanner.jsx): när skannern stängs lossas videoströmmen och kameraspåren stoppas.

## Kontroller och påverkan

- `npm run test:full`: **202/202 godkända**.
- `npm run build`: lyckades; den befintliga varningen om ett JS-chunk på cirka 959 kB kvarstår.
- `npm run prod:check`: produktionen kör fortfarande revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`; inga produktionsfiler eller migreringar ändrades.
- DEV-ändringarna har committats och pushats till `origin/codex/matrik-backup-infrastructure`. Pushen driftsatte inte PROD; produktionspublicering kräver fortfarande en separat uttrycklig beställning.

Mer verifiering finns i [VERIFIERING.md](/home/oscar/projects/matrika/docs/granskning-dev-workflow-2026-12-12/VERIFIERING.md). Hela underlaget ligger i [granskningsmappen](/home/oscar/projects/matrika/docs/granskning-dev-workflow-2026-12-12/).

Skärmbilden från DEV finns i [dev-browser.png](/home/oscar/projects/matrika/docs/granskning-dev-workflow-2026-12-12/dev-browser.png).
