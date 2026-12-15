# Samordning av DEV, PROD och releaseflödet

Granskning och genomförande: 2026-12-15.

## Nuläge

- `codex/matrik-development` är den kanoniska utvecklingsgrenen. Den utgår från den verifierade PROD-revisionen `4375973a8d2fc3a3a6c5c7306bd08dd3fc94bbad`, är pushad till origin och används av standard-DEV.
- PROD kör fortsatt `4375973a8d2fc3a3a6c5c7306bd08dd3fc94bbad` från `/home/oscar/projects/matrik-production`. Produktionsarbetskatalogen är ren. Ingen produktionsdriftsättning eller ändring av produktionsdata har gjorts.
- DEV:s beständiga datakatalog `/home/oscar/.matrik-development` har bevarats. Databasen och Mailpit är friska; katalogen har 76 recept. Frontend och API svarade HTTP 200 på `127.0.0.1:5184` respektive `127.0.0.1:4184`.
- I DEV är Google OAuth inte konfigurerat (`configured=false`); e-postregistrering och DEV-testinloggning är tillgängliga. Därför verifierades inte en riktig Google-inloggning i DEV.

## Funktionell skillnad mellan standard-DEV och PROD

Den enda appkodskillnaden mot PROD är den förbättrade dialogen **Kontouppgifter**:

- Visningsnamn, e-post, inloggningsmetod och anslutningsdatum visas som tydligt märkta fält.
- Dialogen har en enda stängningsåtgärd i stället för en separat avbrytknapp.
- Övriga dialoger behåller sin avbrytknapp.

Ändringen berör `src/HouseholdSettings.jsx`, `src/MatrikDialog.jsx` och `src/style.css`. Den ändrar inte autentiseringslogik, databas eller schema. Logotypen, den utfällbara e-postinloggningen, språkplaceringen, tallrikskontrasten och de tillhörande regressionstesterna finns redan i PROD-revisionen som DEV bygger vidare på. Diffen från PROD innehåller inga borttagna testfiler; den ändrar risk- och releaseflödestester och lägger till profil- och kvottester.

Den äldre `codex/paused-development`-snapshoten har historiska borttagningar av `src/login-preferences.js` och flera äldre inloggningstester (`test/login-email-panel.test.js`, `test/login-language-layout.test.js`, `test/login-logo.test.js`, `test/login-preferences.test.js`). Dessa borttagningar har inte följt med till kanonisk DEV; PROD-kodens testfiler återställdes genom att grenen byggdes direkt från den aktuella PROD-revisionen.

Skärmbilderna från den visuella granskningen av dialogen finns i [desktop-granskningen](/home/oscar/.local/share/codex-status/instances/rosetta/codex-home/worktrees/matrik-development/matrik/docs/granskning-kontouppgifter-2026-12-15/desktop.png) och [mobilgranskningen](/home/oscar/.local/share/codex-status/instances/rosetta/codex-home/worktrees/matrik-development/matrik/docs/granskning-kontouppgifter-2026-12-15/mobile.png).

## Grenar och worktrees som bevarats

Alla 26 befintliga worktrees finns kvar. Inga grenar eller worktrees har raderats. De enda worktrees med lokala ändringar är de två separata WIP-arbetena som anges nedan; övriga worktrees var rena vid inventeringen.

I tabellen är `.../worktrees/NAME/matrik` en förkortning för `/home/oscar/.local/share/codex-status/instances/rosetta/codex-home/worktrees/NAME/matrik`.

| Gren eller HEAD | Worktree | Syfte och status |
|---|---|---|
| `codex/matrik-development` | `/home/oscar/.local/share/codex-status/instances/rosetta/codex-home/worktrees/matrik-development/matrik` | Kanonisk utvecklingsgren och standard-DEV. |
| `codex/matrik-shopping-hierarchy` (`b5e24e4`) | `/home/oscar/projects/matrik` | Äldre checkout; ren men sju commits bakom sin remote. Den används inte längre av standard-DEV. |
| `codex/paused-development` (`0f40ea5`) | `.../worktrees/dev-integration/matrik` | Bevarar den tidigare blandade utvecklingsgrenen. Innehåller bland annat pausade driftsättningsportal- och driftauktoritetsändringar. Dessa är fortsatt frikopplade från standard-DEV och `prod:deploy`. |
| `codex/security-output-hardening` (`b5e24e4`) | `.../worktrees/security-output-hardening/matrik` | Separat, ocommittad säkerhetshärdning av backup- och verktygsutdata samt tillhörande tester och granskningsrapporter. Den är inte integrerad. En separat Git-stash med samma arbete finns kvar som återställningskopia. |
| `codex/account-security-final-polish` (`680217e`) | `/home/oscar/projects/matrik-account-security` | Separat kontosäkerhetsarbete. Den lokala worktreen har ocommittade rapportfiler under `output/`; lokal gren ligger två commits bakom origin. Inget har slagits samman eller skrivits över. |
| `codex/household-integration` (`acf5a60`) | `.../worktrees/household-integration/matrik` | Dokumentation om releaseisolering för hushållsarbete; lokal gren utan upstream. |
| `codex/household-person-integrity` (`05bf16e`) | `.../worktrees/household-person/matrik` | Pågående hushållspersonlänkar och dokumenterad migreringsblockerare. |
| `codex/household-prod-release` (`04ad01d`) | `.../worktrees/household-release/matrik` | Historik och dokumentation för hushållsrelease. |
| `codex/login-email-disclosure` (`92f4f3b`) | `.../worktrees/login-email-disclosure/matrik` | Verifiering och dokumentation av e-postinloggningens release. |
| `codex/login-email-prod-release` (`4375973`) | `.../worktrees/login-email-prod-release/matrik` | Releasegren som motsvarar nuvarande PROD-inloggning. |
| detached `b5e24e4` | `.../worktrees/login-final/matrik` | Bevarad äldre inloggningssnapshot. |
| `codex/login-language-spacing` (`6e473b7`) | `.../worktrees/login-language-spacing/matrik` | Granskningsunderlag för språkväljarens avstånd. |
| `codex/login-page-release` (`cd4b7a5`) | `.../worktrees/login-release/matrik` | Äldre releasegren för inloggningssidans varumärke och kontroller. |
| `codex/release-fastpath` (`a3ce0e3`) | `.../worktrees/release-fastpath/matrik` | Separat releasehistorik och tidsredovisning; fyra commits före origin. Bevarad separat. |
| detached `cd4b7a5` | `.../worktrees/testcount/matrik` | Bevarad snapshot för tidigare testinventering. |
| `codex/matrik-unified-day` (`ea1b4ce`) | `/home/oscar/projects/matrik-63` | Samlade måltidskort och återkoppling för dagen. |
| `codex/brevo-email-infrastructure` (`8e5170f`) | `/home/oscar/projects/matrik-brevo` | Provider-neutral e-postinfrastruktur. |
| `codex/matrik-account-invitations` (`ff1b599`) | `/home/oscar/projects/matrik-design-spanish` | Kontometoder och inbjudningsflöde. |
| `codex/matrik-external-access` (`9482185`) | `/home/oscar/projects/matrik-e` | Historik för extern åtkomst och DNS. |
| `codex/matrik-final-calendar` (`4c89be9`) | `/home/oscar/projects/matrik-final-calendar` | Kalender- och hushållsbackdropbeteende. |
| `codex/matrik-google-pwa-debug` (`ff1b599`) | `/home/oscar/projects/matrik-google-pwa-debug` | Separat Google/PWA-felsökningscheckout; lokal gren utan upstream. |
| `codex/ingredient-icons` (`f289de8`) | `/home/oscar/projects/matrik-ingredient-icons` | Lokala ingrediensillustrationer. |
| detached `4375973` | `/home/oscar/projects/matrik-production` | Produktionscheckout; lämnad orörd och ren. |
| `codex/matrik-shopping-calendar-navigation` (`34e0f52`) | `/home/oscar/projects/matrik-quick-polish` | Synkronisering av inköpskalenderns navigering. |
| `codex/matrik-period-inventory` (`8ed35e7`) | `/home/oscar/projects/matrik-round-ab` | Inventeringsurval och kalenderlayout. |
| `codex/close-menus-outside` (`66b239a`) | `/home/oscar/projects/matrika-menu-dismiss` | Stängning av menyer vid klick utanför. |

En äldre Android/PWA-stash (`9902b54`) finns också kvar. Den lämnades orörd.

## Beständigt release- och utvecklingsflöde

- `npm run dev:check-parity` verifierar den aktiva PROD-tjänstens faktiska processkatalog och revision, senaste driftsättningsjournalpost, standard-DEV:s arbetskatalog samt att både den lokala och pushade kanoniska grenen innehåller aktuell PROD.
- `npm run dev:integrate-production` körs efter varje separat PROD-release. Det kräver en ren kanonisk arbetskopia, kontrollerar den aktiva produktionstjänsten och journalen, och integrerar den faktiskt driftsatta revisionen om den saknas. Vid ny merge körs full testsvit, backuptester och bygge. `-- --push` publicerar den kanoniska grenen; kommandot driftsätter inte PROD.
- `prod:deploy` blockerar tidigt om originens kanoniska gren saknar aktuell produktionsrevision. Därmed kan framtida produktionsförändringar inte tyst falla bort från standard-DEV.
- Paritetskontrollen och driftsättnings-/statuskontrollerna använder nu samma `processWorkingDirectory`-funktion och den verifierade systemd-reservvägen när direkt `/proc/<pid>/cwd`-läsning nekas. Kontrollerna fallerar stängt om tjänstens faktiska katalog inte kan bekräftas.
- Parallella uppgifter använder egna worktrees och profiler: `npm run dev:profile:create -- --name SLUG` skapar separata portar, databasvolym, katalog och hemligheter. Standardprofilen och dess data är reserverade för `codex/matrik-development`.

## Riskklassning

Riskklassningen tittar på diffens innehåll. Ingen hel autentiseringsfil är undantagen från granskning; exempelvis klassas ändringar i `AuthPanel.jsx` efter vad diffen faktiskt gör. CSS, statiska bildresurser, bokstavliga UI-översättningar, enkla lokala formulärhanterare och enkla lokala UI-toggles kan klassas som normal risk. En förekomst av `onChange` räcker inte för utökad risk.

Autentiseringsanrop och auth-rutter, nätverks-/API-anrop, behörigheter, känslig eller beständig lagring, roller, server- och databaskod, schema, backup-/releaseinfrastruktur samt oklara eller blandade ändringar förblir utökad risk. Okända funktioner och effekter i JSX faller nu uttryckligen tillbaka till utökad risk. Ingen manuell etikett kan sänka klassningen. Den faktiska e-postinloggningsreleasen och dess lokala inloggningspreferens finns som innehållspinnad regression och klassas som normal risk; nya eller avvikande lagringsbeteenden godkänns inte av den undantagsregeln.

Testerna täcker ofarliga och riskfyllda `onChange`-hanterare, okända UI-effekter, översättningar, autentisering, behörigheter, nätverk, beständig lagring, blandade releaser, ofullständiga diffar samt den faktiska inloggningsreleasen.

## Backupkvot

`config/backup-policy.json` är enda auktoritativa konfigurationen för den lokala kvoten (`localCapGiB: 30`). Koden räknar bytesvärdet från denna inställning. `backup:check-policy` validerar filens format och intervall; saknad eller ogiltig konfiguration stoppar flödet. Den gamla `MATRIK_BACKUP_LOCAL_CAP_GIB`-miljövariabeln kan inte längre skriva över den nya policyn. Backupskydd, externa mål och återställningskontroller har inte försvagats.

PROD är fortfarande på revision `4375973` och använder därför ännu sin tidigare privata miljövariabelväg. Den är orörd; den nya JSON-policyn gäller standard-DEV och kan börja gälla PROD först genom en separat godkänd release.

## Verifiering

- `npm run test:full`: 261 godkända, 0 underkända, 0 skippade.
- `npm run test:backup`: 27 Python-tester godkända och policykontrollen godkänd.
- `npm run build`: godkänt. Vite rapporterar den befintliga storleksvarningen för huvud-JS-chunken på 964,38 kB jämfört med 500 kB-riktvärdet.
- `test/process-cwd.test.js`: 6 av 6 godkända. Den verkliga `dev:integrate-production`-körningen bekräftade PROD-revisionen mot journalen utan att skapa en merge. `dev:check-parity` godkände lokal gren, origin, PROD och standard-DEV.
- Standard-DEV:s frontend och API gav HTTP 200; databasen och Mailpit var friska och receptkatalogen fanns kvar.
- PROD verifierades som aktiv på den oförändrade revisionen `4375973`; ingen driftsättning gjordes.

## Leverans

Kodändringarna och regressionstesterna finns på den pushade grenen `codex/matrik-development`. Granskningen är sparad i den här mappen. PROD lämnas oförändrad tills en separat release har godkänts.
