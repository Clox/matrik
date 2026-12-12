# Matrik #78 – terminalflöde och installationsgräns

## Status

DEV-knappen heter **Driftsätt**, visar tekniska uppgifter först i en expanderad sektion och begär den aktuella rena Git-HEAD utan att Oscar skriver en SHA. Operatörsgodkännandet är fortsatt separat och kräver en engångskod. Terminalkommandot är `npm run prod:deploy` utan argument; det kan endast begära en driftsättning.

Den fasta root-hjälparen är implementerad och testad. **En verklig driftsättning är ännu inte möjlig.** DEV och PROD kör fortfarande som Oscar UID 1000, de separata Linux-identiteterna saknas, driftauktoritetens tjänsteentrypoint och verifierarens signerade releaseleverans är inte inkopplade, och inget betrott releasepaket finns i den skyddade releaskatalogen. Knappen och terminalkommandot stannar därför säkert vid den saknade driftauktoriteten. Ingen produktionsenhet eller produktionsdata ändrades.

## Revision och verifiering

- Verifierad implementation: `a810eb2869a3954aba974e4a40f6057cab8f9f94` (`codex/matrik-shopping-hierarchy`), pushad till `origin`.
- Produktion kontrollerad efter verifieringen: `fb306f5ed5c16dfd59a776909ce0c334895100e9`, aktiv från `/home/oscar/projects/matrik-production`; `prod:check` passerade. Ingen produktionssättning kördes.
- `release:verify`: 229 tester, 228 godkända, 1 villkorligt UID-test överhoppat i värdprocessen; backuptester 12/12; bygge godkänt; `npm ci --omit=dev` godkänt. Total tid 23,502 s (test 16,495 s; backup 216 ms; bygge 3,189 s; runtimeberoenden 3,602 s).
- Releaseartefaktens SHA-256: `d459977408b520c76785857090fb5ecac310e81b25a07e6bbf4a3571340a552c`; källträdets SHA-256: `a5f5b3f4a6d255f3ef25e44253a59ad868faba303951b2b7381707fd53bba76f`.
- Isolerat installationsprov: verkliga filkopior, extrahering, versionssymlink, testprocessomstart, HTTP-hälsa och automatisk återställning. Separat rootful Docker-prov med fyra Linux-identiteter: 5/5 godkända, inklusive nekad läsning/ändring av hemligheter och produktionskod samt nekad körning av hjälparen från DEV.
- Uppmätt testpaket: godkännande 3 ms; artefakthash 9 ms; källextrahering 62 ms; källhash 1 ms; runtimeextrahering 53 ms; processomstart 117 ms; hälsa 6 ms; totalt 251 ms. Detta är inte en Matrik-produktionsmätning: systemd anropades inte och paketet var en liten isolerad testrelease. Verklig produktionstid är okänd.
- Testet för befintligt normalt kodflöde bekräftar återanvändning av verifierat underlag/artefakt och ingen ny backup i den kodvägen. Den nya root-hjälparen är ännu inte integrerad med denna gräns; återanvändning i verklig driftsättning är därför inte verifierad.

## Återstår och operatörsåtgärd

Koppla in en root-skyddad verifierartjänst som hämtar exakt revision, kör tester/bygge utan produktionshemligheter och publicerar signerad release; koppla in driftauktoritetens tjänst och readiness-kontroller; bind migrations-/risk-/backupgrinden till installationen. Den nya hjälparen utför inga databasmigreringar eller backupoperationer, så sådana releaser måste fortsatt blockeras tills grinden finns.

Oscar behöver inte köra något administratörskommando nu. Att skapa konton eller installera/aktivera hjälparen ensamt skulle inte ge en fungerande tjänst. När tjänstekopplingarna är färdiga krävs administratörsåtgärder för separata `matrik-dev`, `matrik-verify`, `matrik-deploy` och `matrik-prod`-konton, rootägda hjälpar-/nyckelfiler samt serviceinstallation. DEV ska endast läggas i `matrik-dev-submit`; ingen av identiteterna ska ha generell sudo- eller Dockeråtkomst. Ingen deployer, verifierare eller ny produktionsenhet har aktiverats.

Ändringarna uppdaterar inte Quire-statusar.
