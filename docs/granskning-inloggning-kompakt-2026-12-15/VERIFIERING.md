# Verifiering: kompakt inloggning och tallrikskontrast

Datum: 2026-12-15

## Ändringar

- E-postinloggningen kan fällas ut och ihop. Formulärfält förblir monterade så värden behålls när panelen stängs; fel stänger inte panelen.
- Nya användare får e-postpanelen stängd. Endast `email` eller `google` sparas lokalt efter lyckad inloggning. E-postadress och lösenord sparas inte av den nya funktionen.
- Tangentbordsstyrning, reducerad rörelse, lösenordskontroll, autofyllningsnamn och översättningar täcks av tester och visuell kontroll.
- Tallriken har helt ogenomskinligt porslin i sin yta, rent vita högdagrar och kvarvarande neutral skuggning. Omgivningen är transparent. Övrig logotyp, favicon och appikoner är oförändrade.

## Visuell kontroll

DEV-förhandsvisningen kördes från den isolerade arbetskopian på `http://127.0.0.1:5185/`, med API på port 4185. Svenska och spanska kontrollerades i öppet och stängt läge vid 320, 360, 390 och 430 px samt desktop 1440 px. Ingen överlappning eller horisontell skrollning observerades. Registreringslänken låg kvar utanför panelen. Tangentbord, `aria-expanded`, fältvärden efter stängning/öppning och visa/dölj-lösenord kontrollerades.

En separat autofyllning med sparade uppgifter skickades inte. Google OAuth är inte konfigurerat i DEV; ingen live Google-inloggning gjordes.

## Tester och bygge

För releasecommit `4375973a8d2fc3a3a6c5c7306bd08dd3fc94bbad` körde `npm run release:verify` hela testsviten, backuptester, bygge och runtime-installation:

- 255 tester godkända, 0 fel, 0 skippade.
- 23 backuptester godkända.
- Produktionsbygge lyckades; Vite rapporterade att `index`-paketet är cirka 964 kB.
- Runtime-installation godkänd; npm rapporterade 0 sårbarheter.
- Total uppmätt verifieringstid: 48,606 sekunder.

Fyra inloggningsrelaterade testfiler täcker panelen, språk/layout, logotypen och metodpreferensen. Ingen testfil togs bort i releaseomfånget.

## Risk och driftsättning

Riskklassning: **utökad risk**. Full lokal backup och verifiering hos Drive och Dropbox genomfördes före kodbytet. Ingen migrering kördes. Hälsokontrollen verifierade tjänst, webb, API och databas.

Första försöket stoppades innan backupexport eftersom den privata kvoten på 12 GiB understeg det beräknade utrymmet med cirka 55 MB. Den privata inställningen återställdes till dokumenterade 30 GiB med rättighet 0600; inga befintliga punkter togs bort. Därefter slutfördes driftsättningen till PROD.

- Lokal export: 258,670 ms.
- Drive totalt: 165,783 ms; återanvändningskontroll 9,877 ms, staging 12,197 ms, uppladdning 17,952 ms, repositorykontroll 61,298 ms, återläsning 38,217 ms, filer 4,937 ms, databas 13,325 ms.
- Dropbox totalt: 233,465 ms; återanvändningskontroll 8,615 ms, staging 11,054 ms, uppladdning 21,015 ms, repositorykontroll 53,554 ms, återläsning 115,568 ms, filer 5,477 ms, databas 10,573 ms.
- Verifiering av backup: 411,329 ms. Install, omstart och hälsa: 6,332 ms. Deployens tidsatta steg: 710,943 ms.
- PROD kör `4375973a8d2fc3a3a6c5c7306bd08dd3fc94bbad`; `/` och `/api/status` svarade HTTP 200 efteråt.
- DEV frontend och API svarade HTTP 200 efteråt.
