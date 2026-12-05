# Personliga omdömen och gränssnitt – verifiering 2026-12-05

## Ändringar

- Toppraden skrollas med sidan och innehåller logotyp, inställningar och utloggning. Inloggningsvyn har en direkt länk till inloggning.
- Synkroniseringsikonen är en fast overlay och är dold när serverkontakten fungerar och inga ändringar väntar. Statuspanelen visar bara relevanta åtgärder.
- En sammanhängande tillagningstext visas som stycke; flera steg behåller numreringen.
- Bildfokus har två förhandsvisningar: kalender (1:1) och dagvy/recept (4:3). Båda 4:3-vyerna använder `displayImageStyle` och `object-fit: cover`.
- Personer och aktuella betyg lagras i måltidsplanen. Person-ID är stabila. Äldre betyg sparas i `ratingHistory` när ett betyg ändras eller tas bort. Arkivering behåller omdömen och historik.
- De nya åtgärderna går genom samma beständiga offlinekö, konfliktkontroll och operations-ID som övriga vardagsändringar.

## Fysisk Android-telefon

Enhet: CPH2449, ansluten och auktoriserad via ADB. Skärmbilder i `.local/personal-ratings-test/` är lokala testartefakter och versionshanteras inte.

Installerad PWA på `https://lenovard.tailc13527.ts.net:8443/`:

- Service Worker uppdaterades till shell `5f22fc63cef1`; sidan laddade den nya JavaScript-versionen `index-BvUeXVYM.js`.
- Bekräftat att toppraden skrollas bort, att utloggning och inställningar syns direkt och att statusikonen är dold i normalt onlineläge.
- Wi-Fi och mobildata stängdes av. Offlineikonen visades även efter skrollning. Panelen öppnades och Androids fysiska bakåtknapp stängde panelen utan att lämna PWA:n.
- Wi-Fi och mobildata återställdes. Ikonen försvann när serverkontakt återkom. Båda anslutningarna kontrollerades aktiva.
- Kontroll av lokal IndexedDB-kö före nätverksavbrottet: noll väntande operationer. Ingen skrivning gjordes i användarens plan. Serverfilen var efter testerna fortfarande revision 244 med 11 måltider.

Isolerad testmiljö i Android Chrome på `http://127.0.0.1:4175/` via `adb reverse`, med separat serverfil `.local/personal-ratings-test/meal-plan.json`:

- Skärmbilder granskades i porträtt och landskap. Toppraden var i normalt sidflöde och bottennavigeringen låg kvar.
- Testperson lades till och bytte namn; samma person-ID behölls. Ett betyg på fyra stjärnor och en kommentar sparades, ändrades till fem stjärnor offline och visades efter omladdning offline.
- En andra person lades till och bytte namn offline. Båda operationerna överlevde omladdning och synkroniserades i ordning efter återanslutning. Serverfilen slutade med två personer och förväntade namn.
- Betyg togs bort och personen arkiverades. Inga aktuella betyg återstod, medan tre tidigare versioner fanns kvar i historiken.
- Statuspanelen visade en väntande lokal ändring och senast bekräftad synkronisering under avbrottet. Ikonen försvann efter lyckad synkronisering.
- Kort tillagningstext på M001 visades utan lista; utförlig version visade fyra numrerade steg. Bildfokusvyn visade exakt två förhandsvisningar med förväntade bildförhållanden.
- En samtidighetssituation skapades i den isolerade serverfilen: telefonen köade fyra stjärnor offline medan servern fick två stjärnor för samma person och recept. Återanslutningen stoppade kön, panelen visade konflikten och knappen **Visa och lös konflikt** öppnade Planering. Valet **Använd serverns värde** tog bort endast den väntande teständringen; serverns två stjärnor fanns kvar.

## Automatiserat och kvarstående

`npm test` passerade med 114 tester. `npm run build` passerade. Nya tester täcker person-ID vid namnbyte, arkivering, betygshistorik, borttagning och idempotent återförsök på servern.

Skrivande tester kördes i en Chrome-flik på den fysiska telefonen med isolerad testserver; de kördes inte mot användarens installerade PWA-data. Inloggningslänken provades inte genom att logga ut användaren. Google-inloggning på fjärradressen är beroende av den befintliga OAuth-konfigurationen. Samtidiga betygsändringar från två fysiska enheter provades inte; den andra ändringen injicerades direkt i den isolerade serverfilen.
