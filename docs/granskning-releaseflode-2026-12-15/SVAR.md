# Resultat: releaseflödet och PROD-driftsättningen

Releaseförbättringarna är implementerade och pushade till `codex/release-fastpath` och utvecklingsgrenen `codex/matrik-shopping-hierarchy`. PROD kör releasekodrevision `aad5ea6847eeee379e6386ed0cdf3f5dd98b8578`. Riskklassningen gav **utökad risk**, inga migreringar kördes, och en ny komplett backup verifierades hos båda externa målen före kodbytet.

## Verifiering

- Slutlig releaseverifiering för exakt PROD-kodrevision: 247 tester godkända, inga skippade, 23 backuptester godkända, produktionsbygge och runtimeinstallation godkända. Total verifieringstid var 41,978 sekunder.
- Den integrerade utvecklingsgrenen passerade hela sviten: 264 godkända, ett skippat, inga fel. Tester för pausade portal-/installerfunktioner och utvecklingsverktyg finns kvar där.
- Testminskningen från 251 godkända + 1 skippat till de ursprungliga 244 godkända i den scoped releasegrenen kom från 8 testfall som bara fanns på den bredare utvecklingsgrenen: 7 godkända och 1 skippat. En ren PROD-bas hade 234 godkända. Ingen befintlig PROD-säkerhetskontroll försvann. Det slutliga releasepaketet tillför ytterligare tester och har 247 godkända.
- PROD:s tjänst och processkatalog stämmer med `aad5ea6`; produktionskatalogen är ren. PROD-sidan och `/api/status` svarade HTTP 200.
- DEV:s separata tjänst och databas är fortsatt igång; DEV-sidan och `/api/status` svarade HTTP 200. Den aktiva DEV-processen kör fortfarande sin tidigare kodrevision; releaseförbättringarna har pushats till utvecklingsgrenen men DEV-tjänsten startades inte om.

## Uppmätt driftsättningstid

Deployverktygets tidsmätning efter remote refresh var **11 min 18,176 sekunder**. Remote refresh tog ytterligare 0,981 sekunder; den uppmätta tiden från refreshstart till journalföring var **11 min 19,163 sekunder**. Full releaseverifiering kördes dessförinnan och tog 41,978 sekunder.

| Fas i PROD-driftsättningen | Uppmätt tid |
| --- | ---: |
| Preflight, risk-, migrerings-, disk- och backupkontroller samt operatörsbekräftelse | 8,983 s |
| Ny komplett backup, steg totalt (exportmätning inom steget) | 264,165 s (4 min 24,165 s; export 264,160 s) |
| Komplett backupverifieringssteg, inklusive lokal återställningskontroll och båda målen | 398,231 s (6 min 38,231 s) |
| Kodinstallation | 1,486 s |
| Omstart | 0,027 s |
| Hälsokontroll | 5,283 s |
| Journalföring | 0,001 s |
| **Deployverktygets total efter remote refresh** | **678,176 s** |

De separata målvisa fasvärdena lämnar cirka åtta sekunder per mål som subprocess-/fasstartsoverhead; det ingår i respektive mål-total. Fasvärdena är avrundade till millisekunder.

Fasvärden per externt mål:

| Mål | Kontroll av återanvändning | Staging | Uppladdning | Repositorykontroll | Återläsning | Filkontroll | Databas | Totalt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Drive | 8,778 s | 12,302 s | 16,874 s | 53,558 s | 44,204 s | 4,169 s | 23,537 s | 171,289 s |
| Dropbox | 8,346 s | 16,969 s | 21,326 s | 56,801 s | 89,042 s | 3,800 s | 12,446 s | 216,705 s |

Jämfört med den tidigare uppmätta driftsättningen på 17 min 46,8 sekunder tog deployverktygets mätta intervall 6 min 28,6 sekunder kortare. En normal code-only-driftsättning utan ny komplett backup har ännu inte körts i PROD och dess tidsvinst är fortfarande uppskattad.

## Fel som hittades och åtgärdades

Första preflight stoppade före backup eftersom direkt läsning av PROD-processens Node-version nekades av `/proc`. En begränsad `systemd --user`-reservkontroll verifierade samma Node 22-version och integrerades fail-closed.

Nästa försök skapade en komplett skyddad backup men den externa återläsningen stoppades när Restic försökte återställa värddatorns `/tmp`-metadata. Återställningen begränsades till Matrik-snapshotens exakta underkatalog. Den redan skapade backupen verifierades därefter hos Drive och Dropbox. Ingen backup raderades och ingen retention kördes.

Se [analysen](ANALYS.md) samt uppdaterade instruktioner i [utvecklingsmiljön](../utvecklingsmiljo.md) och [backupinfrastrukturen](../backupinfrastruktur.md).
