# Resultat: Matrik-inloggningen driftsatt

Den kompakta inloggningssidan och den korrigerade, helt ogenomskinliga vita tallriken är driftsatta i PROD. PROD kör revision 4375973a8d2fc3a3a6c5c7306bd08dd3fc94bbad; tjänsten är aktiv och arbetskopian ren. Inga databasmigreringar kördes och autentiseringslogiken ändrades inte.

## Commit och push

- Produktionsrelease: `codex/login-email-prod-release`, kodcommit `4375973`.
- Funktionsgren: `codex/login-email-disclosure`, commit `abe2d96`.
- Båda grenarna är pushade till origin. Releasegrenen bygger på den verifierade produktionsrevisionen `2cf2b02` och innehåller endast den här inloggningsändringen samt relaterade granskningsunderlag.

## Risk och backup

Riskklassningen blev **utökad risk** eftersom releasen ändrar inloggningskomponenten, lägger till lokalt minne av senast lyckad metod och innehåller en översättning i en datakatalog som klassas konservativt. Den obligatoriska kompletta backupen skapades lokalt och verifierades hos både Drive och Dropbox. Båda målen klarade repositorykontroll, återläsning, filkontroll och isolerad databasåterställning.

Första deployförsöket stoppades före export: den privata backupkvoten stod på 12 GiB, vilket var cirka 55 MB under behovet för ytterligare en punkt. Dokumentationen anger 30 GiB. Jag ändrade endast den privata kvotinställningen till det dokumenterade värdet, behöll rättigheten 0600 och raderade inga befintliga backup-punkter. Det fanns cirka 42,7 GiB ledigt diskutrymme. Därefter passerade backup- och återställningskontrollerna.

## Uppmätt tidsåtgång

Den lyckade deploykörningen gick från 12:29:09 till 12:41:01 UTC: **11 min 53 sekunder**. Deployverktygets tidsatta steg summerade till 11 min 50,943 sekunder; detta exkluderar cirka en sekunds origin-uppdatering och terminal-/skalstart.

| Fas | Uppmätt tid |
| --- | ---: |
| Lokal komplett export | 4 min 18,670 sek |
| Lokal exportfas inklusive wrapper | 4 min 18,774 sek |
| Verifiering av backup hos båda målen | 6 min 51,329 sek |
| Installation, omstart och PROD-hälsa | 6,332 sek |
| Deployflödets tidsatta steg totalt | 11 min 50,943 sek |
| Första, blockerade försöket | 37,877 sek; ingen export eller kodväxling |
| Första försöksstart till lyckad driftsättning | 19 min 50,835 sek, inklusive felsökning och kvoträttning |

| Backupfas | Drive | Dropbox |
| --- | ---: | ---: |
| Återanvändningskontroll | 9,877 sek | 8,615 sek |
| Staging | 12,197 sek | 11,054 sek |
| Uppladdning | 17,952 sek | 21,015 sek |
| Repositorykontroll | 61,298 sek | 53,554 sek |
| Återläsning | 38,217 sek | 115,568 sek |
| Filkontroll | 4,937 sek | 5,477 sek |
| Isolerad databasåterställning | 13,325 sek | 10,573 sek |
| Mål totalt | 2 min 45,783 sek | 3 min 53,465 sek |

## Verifiering

- Exakt releasecommit: 255 tester godkända, 0 underkända, 0 skippade; 23 backuptester godkända. Produktionsbygge och runtime-installation godkända. Releaseverifieringen tog 48,606 sekunder.
- Inloggningsregressionerna: 8/8 godkända. Ingen testfil togs bort i releaseomfånget.
- PROD: deployens hälsokontroll passerade; efteråt var tjänsten aktiv på målrevisionen och både `/` och `/api/status` svarade HTTP 200.
- DEV: frontend på port 5185 och API på port 4185 svarade HTTP 200; API:t visade e-postregistrering och testkonton tillgängliga. Den isolerade DEV-miljön saknar Google OAuth-konfiguration, så Google-inloggning provades inte live.
- Layouten granskades på 320, 360, 390 och 430 px samt desktop 1440 px, på svenska och spanska, i öppet och stängt läge. Ingen överlappning eller horisontell skrollning observerades.
- Bygget lyckades med en befintlig Vite-varning om att JavaScript-paketet `index` är cirka 964 kB.

## Skärmbilder

- [Mobil 320 px, stängd](./mobil-320-stangd.png)
- [Mobil 390 px, öppen](./mobil-390-oppnad.png)
- [Spanska, mobil 430 px, öppen](./spanska-mobil-430-oppnad.png)
- [Desktop 1440 px, stängd](./dator-1440-stangd.png)
- [Desktop 1440 px, öppen](./dator-1440-oppnad.png)
- [Tallriken mot röd bakgrund](../granskning-vit-tallrik-2026-12-15/rod.png)
- [Tallriken mot sidans ljusa bakgrund](../granskning-vit-tallrik-2026-12-15/ljus.png)
