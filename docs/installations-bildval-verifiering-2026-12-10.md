# Lokal verifiering av installation och receptbildval

Datum: 2026-12-10. Uppgifter #54 och #57. Kodbas: `9787e4f`, som innehåller den av användaren angivna produktionsrevisionen `680217e`. Utvecklingsgren: `codex/install-recipe-image-picker`. Remote hämtades och jämfördes igen inför leverans; inga nyare ändringar fanns på basgrenen. Den tidigare testsviten finns kvar.

## Implementation

Installationslänken ligger fristående nedanför inställningspanelerna och finns även på inloggningssidan. Samma hook hanterar båda. `beforeinstallprompt` fångas innan React laddas och konsumeras en gång, direkt i klickflödet. Accepterad dialog är inte i sig bevis på slutförd installation. Bekräftat `appinstalled`, standalone-läge och webbläsarens `getInstalledRelatedApps()` för samma manifest döljer kontrollen; saknat stöd eller tomt svar betraktas inte som installerat. Manifestets tidigare identitet, beräknad från `/`, behålls och självassociation läggs till för installationskontrollen. Äldre WebAPK:er kan behöva få sitt manifest uppdaterat av Chrome innan detta API kan bekräfta dem.

Hjälpen följer appens svenska/spanska före och efter inloggning. Separat språkväljare är borttagen. Android, iPhone, iPad med desktopagent, Safari på Mac och övrig desktop får olika anvisningar. Dialogen har fokusfångst, Escape och kompakt layout. Androidanvändare hänvisas inte till att prova samma webbläsare igen. Befintliga regler för tredje separata användningstillfället, minst 30 dagars uppskjutning och permanent lokalt avböjande är bevarade. Rekommendationen stängs när ett kritiskt flöde eller annan vy tar över.

Receptvyns befintliga bildredigering får miniatyrer när minst två olika original finns. Val, fokus och zoom ligger i ett lokalt utkast fram till Spara. Varje original identifieras av befintligt fil-ID och får egna fokusvärden. Avbryt skriver ingenting. Gamla receptvisa fokusvärden läses bakåtkompatibelt och flyttas till det ursprungliga bild-ID:t vid första sparandet i format version 2. Andra recept och tidigare sparade bildinställningar bevaras. Originalen kopieras inte. Den befintliga maxgränsen och originalets 1:1-gräns används i receptredigeraren.

Servern kräver systemadministratör och CSRF för skrivning, validerar bildtillhörighet och hela fokusbatchen innan atomisk filskrivning. Den publicerade katalogen, Sheet och kortproduktionens bildval/beskärning skrivs inte av appredigeraren. Bild-API:ets befintliga standardbild är kvar för kortflöden; appens explicita bild-ID används av receptlista, receptvy, kalender och dagvy. Nya katalogläsningar ger sparat appval även för andra användare. Efter Spara uppdateras både IndexedDB och Service Workers katalogcache så att senaste fokus inte ersätts av en äldre kopia offline.

## Testmiljö och resultat

Separat lokal byggd app: `http://127.0.0.1:4184/`, från arbetskopian i Windows. Separat testkonfiguration, sessionsfil, tillåtelselista, fokusfil och syntetisk publicerad katalog ligger i `.local/install-image-test/`. Två lokala testkonton och två recept används; ett recept har tre provbilder och det andra en bild. Google-värdena är uttryckliga dummyvärden för lokal granskning; inget riktigt OAuth-anrop ingår. Appen använder den separata DML-rollen `matrik_fixture`.

Docker fanns redan installerat och startades. PostgreSQL 17 körs i den separata containern `matrik-install-image-test`, med port `127.0.0.1:55439` och databasen `matrik_test`. Testuppgifterna är genererade, inga produktionsuppgifter används. Inga nya Windows-tjänster installerades. Den tidigare okonfigurerade utvecklingsservern på 5173/4173 har inte ersatts eller stoppats.

| Kontroll | Resultat |
| --- | --- |
| Hela sviten i Linux-container, Node 24, PostgreSQL 17 | 192 godkända, 0 fel, 0 överhoppade |
| Hela sviten på Windows med samma separata PostgreSQL | 191 godkända, 1 plattformsfel, 0 överhoppade |
| Produktionsbygge på Windows | Godkänt; befintlig varning om JS-paket över 500 kB |
| Produktionsbygge i Linux-container | Godkänt; samma paketstorleksvarning |
| Git diff-kontroll | Godkänd |

Windows-felet är den oförändrade kontrollen i `test/auth-session.test.js` av filrättigheten `0600`. Windows rapporterar `0666` genom Node, trots `writeFile(..., {mode: 0o600})` och `chmodSync(..., 0o600)`. Node dokumenterar att Windows saknar motsvarande åtskillnad mellan ägare, grupp och övriga i dessa POSIX-bitar. Exakt samma test godkänns i Linux. Testet har inte tagits bort, hoppats över eller försvagats. Detta är inte en verifiering av produktionsmaskinens verkliga filrättigheter.

Kommandon för lokal återkörning (testmiljön måste vara igång):

```powershell
node --env-file=.local/install-image-test/test.env --test
npm run build
```

Linux-körningen använde en ren kodkopia utan Windows-beroenden eller privata filer, `npm ci`, hela `npm test` och `npm run build` i `node:24-bookworm-slim`, ansluten enbart till testcontainern. Den ursprungliga svitens 183 tester finns kvar; nio tester har tillkommit.

## Praktiskt verifierat i inbyggd webbläsare

- Administratörens bildbyte, omedelbar förhandsvisning, zoom och dragning av fokus.
- Flera bildbyten återställer respektive bilds zoom inom utkastet.
- Avbryt efter flera bildbyten lämnar den äldre fokusfilen oförändrad.
- Spara bekräftar bildval och beskärning tillsammans. Återöppning och omladdning behåller värdena.
- Recept med en bild saknar miniatyrväljare. Normalt läsläge saknar väljare.
- Ett separat vanligt testkonto ser sparad bild och beskärning, men inga administrativa bildkontroller.
- Kalender, dagvy, receptlista och receptvy använder det sparade fil-ID:t och samma fokus/zoom.
- Testservern stoppades och appen laddades om från Service Worker: den senast sparade bilden med fokus `58/10` och zoom `130 %` visades med verkligt inlästa bildpixlar. Därefter startades den isolerade servern igen.
- Svenska och spanska installationsdialoger före och efter inloggning samt länkens fristående placering i Inställningar.
- Desktop 1440 × 1000 och mobilvy 390 × 844. Dialogkontroll vid 320 × 740 gav dokumentbredd 320 och dialogbredd 288, utan horisontell överströmning.

## Simulerat/automatiserat och återstående praktiska kontroller

Den riktiga webbläsarens PWA-installationsdialog, avbruten dialog, tidig promptfångst, engångskonsumtion, bekräftad installation och okänt installationstillstånd är automatiskt testade med simulerade webbläsarhändelser/API:er. De har inte verifierats genom en verklig installation på en fysisk enhet i denna omgång. Safari- och Androidtexter är automatiskt renderade mot simulerade plattformsegenskaper och kontrollerade mot officiella guider. Det är inte fysisk iOS-verifiering.

ADB hittade den anslutna Android-enheten `IB6PFEY99TGUS4TO`, skärm 1240 × 2772, och USB-vidarebefordran av port 4184 fungerade. Kommandot som skulle öppna testadressen i telefonens Chrome avvisades av automatisk säkerhetsgranskning med `blocked by policy`. Därför har de praktiska Android-funktionsproven inte slutförts. Ingen fysisk iPhone/iPad har testats.

Produktionens aktuella revision, tjänstens arbetskatalog, fullständig driftverifiering, komplett backup och återställningsprov samt driftsättning återstår tills produktionsåtkomst finns. Inga produktionsdata har använts eller ändrats. Quire-statusar har inte ändrats och #64 har inte påbörjats.

## Granskningsbilder

Lokalt granskningsunderlag finns i `.local/reviews/2026-12-10-installation-receptbildval/`. Bilderna visar enbart syntetiska testdata. Sju PNG-filer visar desktop och mobilvy, installationslänk före/efter inloggning och svenska/spanska dialoger. Faktiska bildmått kontrollerades och bilder inspekterades i originalstorlek. Desktopbilder är 1425–1440 pixlar breda; mobilbilder 375–390 pixlar breda. Inga bilder har förstorats.

Avvikelse från kravet på en helt förlustfri fångst: webbläsarverktyget levererar JPEG. Dessa pixelbilder har sparats som PNG med förlustfri PNG-komprimering utan omskalning, men ursprunglig JPEG-fångst är fortfarande en kvalitetsbegränsning. Windows-verktyget för direkt fönsterfångst stoppade åtkomsten eftersom Chromes aktuella adress inte kunde verifieras. Bilderna är granskningsunderlag, inte bevis på fysisk Android- eller iOS-testning.

## Officiellt underlag

- [Chrome: Get Installed Related Apps](https://developer.chrome.com/docs/capabilities/get-installed-related-apps)
- [Google: installera webbappar på Android](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=sv)
- [Apple: webbapp på iPhone](https://support.apple.com/sv-se/guide/iphone/iphea86e5236/ios)
- [Apple: webbapp på iPad](https://support.apple.com/en-gb/guide/ipad/ipad8f1f7a29/ipados)
- [Apple: webbappar på Mac](https://support.apple.com/en-ca/104996)
- [Node 24: filrättigheter och Windows-begränsning](https://nodejs.org/download/release/v24.19.0/docs/api/fs.html)
