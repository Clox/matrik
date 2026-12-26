# Sammanslagning och städning av Matrik-arbetskopior

Granskning 2026-12-26. Ingen produktionssättning eller radering av de angivna arbetskopiorna har gjorts.

## Revisioner och sammanslagning

`prod:status` bekräftade aktiv produktion från `/home/oscar/projects/matrik-production` på `fa4b16fc36115495ad98ec162dbbbd662f522580`. DEV hade samma checkoutrevision. GitHub hämtades före jämförelsen. Tio äldre arbetskopiors HEAD ingår redan i produktionshistoriken. Den tidigare sammanfattningens antal nio var fel.

`matrika-menu-dismiss` hade två commits utanför både DEV och PROD. De har sammanförts med aktuell DEV i granskningsgrenen `codex/matrik-worktree-review-2026-12-26`. En konflikt i hushållsvyn löstes genom att behålla den nyare person- och medlemslogiken och lägga till menystängningen. Måltidskortet stänger menyn vid klick utanför den utan att stänga en pågående åtgärdsform inom kortet. Menyer stängs också när en knapp väljs. Escape återför fokus till sammanfattningen när fokus finns i menyn.

## Lokal information

De tio äldre kopiornas `.local` och `output` har kopierats till ett separat privat utrymme utanför Git. 1 376 filer kopierades och jämfördes med SHA-256. Originalen finns kvar. Kopian ligger under `~/.local/share/matrik-worktree-review/2026-12-26/` med privata rättigheter. Den innehåller privat material och ska inte publiceras. Jämförelsen verifierar kopierade filer, den ersätter inte återställningsprov av produktionsbackup.

Följande elva kataloger kan föreslås för separat raderingsgodkännande efter att den nya revisionen har driftsatts och verifierats. Kontrollera återigen processer, Git-status och privata filer omedelbart före borttagning.

- `matrik-63`
- `matrik-account-security`
- `matrika-menu-dismiss`
- `matrik-brevo`
- `matrik-design-spanish`
- `matrik-e`
- `matrik-final-calendar`
- `matrik-google-pwa-debug`
- `matrik-ingredient-icons`
- `matrik-quick-polish`
- `matrik-round-ab`

`matrik-production` ska vara kvar. Den öppna arbetskopian och dess gemensamma Git-katalog ska också vara kvar. Brancher raderas inte som del av städningen.

## Verifiering

Full Linux/PostgreSQL-testsvit kördes med 349 godkända och ett överhoppat privat katalogtest. En separat tillfällig DEV-databas användes för webbläsarkontroll av hushållsmenyn. Klick utanför och Escape stängde menyn, och Escape återförde fokus. Mobilvyn kontrollerades också. Den tillfälliga testmiljön stängdes och togs bort. Bilderna visar syntetiska testkonton i DEV.

- [Desktop](./desktop-meny.png) i 2880 × 1800 pixlar
- [Mobil](./mobil-meny.png) i 1170 × 2532 pixlar

Slutverifiering med `release:verify` ska göras efter sista committen. Driftsättning kräver separat uttryckligt godkännande. Radering kräver ett eget uttryckligt godkännande av den granskade listan.
