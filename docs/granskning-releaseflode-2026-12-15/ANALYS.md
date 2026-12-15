# Releaseflödesförbättringar och faktisk PROD-driftsättning

## Utgångsläge och testomfång

Utgångsrevisionen i PROD var `cd4b7a5dd9dc4e660521f4d09ce45a3365c30859` i den rena katalogen `/home/oscar/projects/matrik-production`. Förbättringarna utvecklades i en separat release-arbetskopia. Den ursprungliga utvecklingsarbetskoppans ocommittade filer stagedes eller ändrades inte.

Testantalet kontrollerades i rena arbetskopior:

| Revision/variant | Godkända | Skippade | Totalt |
| --- | ---: | ---: | ---: |
| PROD-bas `cd4b7a5` | 234 | 0 | 234 |
| Tidigare bred utvecklingsrevision `b5e24e4` | 251 | 1 | 252 |
| Ursprunglig PROD-scoped release | 244 | 0 | 244 |
| Slutlig PROD-release `aad5ea6` | 247 | 0 | 247 |
| Integrerad utvecklingsgren efter ändringen | 264 | 1 | 265 |

Skillnaden mellan 252 tester i den breda utvecklingsrevisionen och 244 i den första PROD-scoped releasen var åtta testfall: sju godkända och ett skippat. De följde med pausad portal-/installer-/auktoritetskod och utvecklingsverktyg på utvecklingsgrenen. Den scoped releasen byggdes från PROD och tog inte bort säkerhetskontroller ur PROD. Processkatalogens skydd täcks i releasegrenen av de gemensamma processkatalogtesterna. Den fullständiga slutliga releaseverifieringen passerade med 247 godkända tester och inga skippade. Den integrerade utvecklingsgrenen behåller de övriga testerna och passerade med 264 godkända och ett skippat.

## Genomförda ändringar

- `npm run release:scope -- --from PROD_SHA` kontrollerar tidigt att produktionsrevisionen är en anfader till HEAD, kräver ren arbetskopia och redovisar commit-/filomfång, diffstorlek och risk innan full releaseverifiering.
- Riskklassningen utgår från ändringens påverkan. `onChange` ensamt ger inte längre utökad risk. Nya händelsebindningar klassas fortsatt försiktigt; nätverksanrop, beständig lagring, autentisering, behörighet, skyddade sökvägar och okända produktionspåverkande filer behåller utökad risk. En blandrelease får striktaste risknivån.
- Den faktiska inloggningsdiffen ingår som regressionstest och klassas som normal risk eftersom den endast flyttar befintlig språk-UI-hantering och inte ändrar autentisering eller beständig data.
- Normal risk använder befintligt code-only-flöde med verifierad exakt revision/artefakt, journalrefererad lokal rollbackpunkt och färsk status från både Drive och Dropbox. Tester blockerar code-only när rollbackpunkten eller något backupmål saknas. Utökad eller osäker risk kräver fortsatt en ny komplett backup och full återställningskontroll hos båda målen.
- Status och driftsättning använder samma `processWorkingDirectory`-funktion och samma begränsade `systemd --user`-reservväg när `/proc/<pid>/cwd` nekas. PROD-processens Node-version verifieras också genom motsvarande reservväg när `/proc/<pid>/exe` nekas. Fel eller ogiltigt svar misslyckas stängt.
- Utökad backup exporteras och verifieras lokalt en gång, skyddsmärks före extern överföring och går sedan till Drive och Dropbox. Dubblerad oskyddad uppladdning före deployment-skydd är borttagen.
- Mätningarna innehåller export och separata målvisa faser: kontroll av återanvändning, staging, uppladdning, repositorykontroll, återläsning, filkontroll och isolerad databasåterställning. Återanvänd snapshot rapporterar också sina faktiska återläsnings- och verifieringsfaser.
- Restic-återläsning väljer nu den exakta Matrik-snapshot-underkatalogen. Det undviker att återställa värddatorns `/tmp`-metadata och ändrar inte innehålls-, hash- eller databasverifieringen.
- Full releaseverifiering är kvar: Linux/PostgreSQL-testsvit, backuptester, produktionsbygge och runtimeinstallation. Scopekontrollen körs före den fullständiga verifieringen.

## Första försöken och korrigeringar

Första deploy-preflight stoppade före backup eller kodbyte eftersom `/proc/<pid>/exe` nekades och målmiljöns Node-version därför blev okänd. Den nya `systemd --user`-reservvägen läste PROD:n Node 22.21.1; artefakten kördes med samma huvudversion. Kompatibilitetsgrinden lättades inte.

Det första bekräftade försöket skapade en ny komplett backup på 318,702 sekunder, men den externa verifieringen misslyckades när Restic försökte återställa `/tmp`-metadata. Tjänst och PROD-revision förblev orörda. En lokal återställningskontroll passerade. En isolerad Restic-provåterläsning visade att återställning av exakt snapshot-underkatalog fungerar. Koden och testerna uppdaterades; den redan skyddade backupen verifierades sedan hos båda målen. Den första backupen finns kvar och ingen retention eller radering kördes.

## Uppmätt tidsåtgång för lyckad driftsättning

Releaseverifieringen för exakt releasekodrevision `aad5ea6847eeee379e6386ed0cdf3f5dd98b8578` tog 41,978 sekunder: hela Node-sviten 29,768 s, backuptester 0,437 s, bygge 6,032 s och runtimeinstallation 5,741 s.

Deployverktygets `totalElapsedMs` var 678,176 sekunder (**11 min 18,176 s**) från efter remote refresh till journalföring. Själva refreshsteget tog ytterligare 0,981 sekunder. Tiden från refreshstart till journalföring var 679,163 sekunder (**11 min 19,163 s**). Riskklassningen var utökad och inga migreringar kördes.

| Driftsättningsfas | Uppmätt tid |
| --- | ---: |
| Preflight: PROD/release-, risk-, migrerings-, artefakt-, disk- och backupkontroller samt operatörsbekräftelse | 8,983 s |
| Ny komplett backup, steg totalt (exportfasen inom steget) | 264,165 s; exportmätning 264,160 s |
| Komplett backupverifieringssteg, lokal återställning och två mål | 398,231 s |
| Kodinstallation | 1,486 s |
| Tjänsteomstart | 0,027 s |
| Health-check för tjänst, webb, API och databas | 5,283 s |
| Journalföring | 0,001 s |
| **Deployverktygets total efter remote refresh** | **678,176 s** |

Remote refresh före tidsmätaren tog 0,981 s. Därmed blev totalen från remote refresh till journalföring 679,163 s; avrundning i separata fasvärden ger 679,157 s.

Exportmätningen är fem millisekunder kortare än det övergripande complete-backup-steget. Målvisa fasvärden lämnar cirka åtta sekunder per mål som subprocess-/fasstartsoverhead; den tiden ingår i respektive mål-total.

Målvisa backupfaser under den lyckade releasen:

| Mål | Kontroll av återanvändning | Staging | Uppladdning | Repositorykontroll | Återläsning | Filkontroll | Databas | Mål totalt |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Drive | 8,778 s | 12,302 s | 16,874 s | 53,558 s | 44,204 s | 4,169 s | 23,537 s | 171,289 s |
| Dropbox | 8,346 s | 16,969 s | 21,326 s | 56,801 s | 89,042 s | 3,800 s | 12,446 s | 216,705 s |

Mellanliggande manuell verifiering av den första skyddade backupen tog 352,646 sekunder: Drive 129,991 s och Dropbox 222,591 s. Den återanvände samma lokala punkt och genomförde full extern återläsning, fil- och databaskontroll samt repositorykontroll. Den ingår inte i de 11 min 18,176 sekunderna för den lyckade driftsättningen.

Föregående faktiska driftsättning tog 17 min 46,8 sekunder, varav backup och verifiering tog 16 min 57,8 sekunder. Jämfört med deployverktygets uppmätta 11 min 18,176 sekunder är skillnaden 6 min 28,6 sekunder. En normal code-only-release utan ny komplett backup uppskattades tidigare till cirka 49 sekunder men har inte mätts i PROD. Ingen begränsad testprofil infördes.

## Efterkontroll och skydd

PROD kör rent på `aad5ea6847eeee379e6386ed0cdf3f5dd98b8578`; `prod:status` och `prod:check` passerade. `https://matrik.se/` och `/api/status` gav HTTP 200. DEV:s tjänst och databas förblev separata och fungerande; den aktiva DEV-processen startades inte om. Fjärrgrenen `codex/matrik-shopping-hierarchy` innehåller releaseförbättringarna och den fullständiga sviten passerade.

Ingen skarp rollback, produktionsdatabasåterställning, retention eller radering utfördes. Backupens två externa skydd och den nya lokala rollbackpunkten bevaras enligt befintliga regler.
