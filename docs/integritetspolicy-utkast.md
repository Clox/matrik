# Förslag till integritetspolicy för Matrik

**Utkast för granskning – publicera inte innan fälten nedan är beslutade.** Texten beskriver den nuvarande familjeinstallationen. En kommersiell lansering kräver en ny granskning av ansvarig part, rättsliga grunder, lagringstider, avtal och eventuella nya tjänster.

## Uppgifter som måste beslutas före publicering

- **Ansvarig:** `{{ANSVARIG_NAMN}}` (person eller registrerad verksamhet).
- **Kontakt:** `{{KONTAKT_EPOST}}` (fungerande adress som får visas offentligt).
- **Rättslig grund:** bekräfta om behandlingen för konton och hushåll ska beskrivas som nödvändig för tjänsten enligt ett användaravtal eller som berättigat intresse i den nuvarande familjeanvändningen. Texten nedan ska anpassas till det beslutet.
- **Gallring:** bestäm hur länge avslutade konton/hushåll, historik och operativa/redaktionella backuper sparas. Nu finns ingen automatisk slutlig gallring av dessa poster.
- **Mottagare och överföringar:** granska aktuella personuppgiftsbiträdesvillkor för Cloudflare och Google innan kommersiell lansering.

## Föreslagen offentlig text

### Integritetspolicy för Matrik

Senast uppdaterad: `{{DATUM}}`

Matrik är en tjänst för måltidsplanering, recept och inköpslistor i hushåll. `{{ANSVARIG_NAMN}}` ansvarar för behandlingen av personuppgifter i denna installation. Kontakta `{{KONTAKT_EPOST}}` om du har frågor eller vill utöva dina rättigheter.

**Vilka uppgifter behandlas?** När du loggar in med Google får Matrik ditt unika Google-konto-ID (`sub`), namn och verifierade e-postadress. Matrik sparar konto-ID och visningsnamn i databasen; e-postadressen används i sessionen och kan även sparas i en separat serverbaserad lista över familjekonton som får logga in. Om du deltar i ett hushåll behandlas också hushållsnamn, medlemskap och behörigheter samt innehåll som hushållet skapar: planering, inköpslistor, personer, receptomdömen och kommentarer, inbjudningar och ändringshistorik. Tekniska uppgifter som sessions-ID, tidpunkter för ändringar och nödvändiga säkerhetsuppgifter behandlas för drift och skydd. Receptkatalogens redaktionella uppgifter och bilder hämtas separat från Google Sheets och Drive av den som administrerar Matrik.

**Varför?** Uppgifterna används för att identifiera dig, ge rätt hushåll åtkomst till rätt innehåll, synkronisera mellan enheter, hantera inbjudningar, skydda tjänsten och kunna återställa data vid driftfel. Matrik använder inte dina Google-kontouppgifter för reklam och läser inte dina privata Google Drive- eller Sheets-filer vid vanlig inloggning. Den vanliga Google-inloggningen begär endast `openid`, `email` och `profile`. Redaktionell åtkomst till ett särskilt receptark och en särskild bildmapp ges separat av systemadministratören.

**Rättslig grund:** `{{RATTSLIG_GRUND_OCH_MOTIVERING}}`.

**Var lagras uppgifterna?** Hushållsdata och konton ligger i PostgreSQL på Matriks egen server. Servern tar lokala säkerhetskopior. Enheten kan lagra innehåll, bilder och väntande offlineändringar lokalt i webbläsarens cache, IndexedDB och localStorage. Matrik använder nödvändiga cookies för inloggad session och för att skydda Google-inloggningen; sessionscookien gäller högst 30 dagar och OAuth-state-cookien högst 10 minuter. Matrik använder inte reklam- eller analyscookies.

**Vilka får uppgifterna?** Andra medlemmar i samma hushåll kan se det hushållsinnehåll som deras behörighet medger. Google behandlar uppgifter när du väljer Google-inloggning. Cloudflare förmedlar krypterad trafik till Matriks server och kan behandla tekniska anslutningsuppgifter. Systemadministratören kan behandla uppgifter för support, säkerhet och backup. Matrik säljer inte personuppgifter.

**Lagringstid:** sessioner upphör efter högst 30 dagar eller vid utloggning. Konton, hushållsinnehåll, ändringshistorik och säkerhetskopior sparas enligt `{{GALLRINGSREGEL}}`. Vi behöver besluta och införa denna regel före publicering av policyn.

**Dina rättigheter:** du kan begära information om dina uppgifter, rättelse, radering, begränsning och i vissa fall dataportabilitet eller invända mot behandlingen. Kontakta `{{KONTAKT_EPOST}}`. Vissa uppgifter kan behöva behållas för andra hushållsmedlemmars åtkomst eller för att uppfylla rättsliga skyldigheter; sådana undantag bedöms vid en begäran. Du kan lämna klagomål till Integritetsskyddsmyndigheten, [imy.se](https://www.imy.se/).

**Ändringar:** om vi ändrar hur Matrik behandlar personuppgifter uppdaterar vi denna sida och datumet ovan.

## Underlag

- [IMY: Vad ska en integritetspolicy innehålla?](https://www.imy.se/vanliga-fragor-och-svar/vad-ska-en-integritetspolicy-innehalla/)
- [Google: krav för OAuth-varumärkesverifiering](https://developers.google.com/identity/verification/authentication-policy-compliance)
- Matriks faktiska databasstruktur i `migrations/001_households.sql`, sessionskod i `server/session.js`, inloggningsscopes i `server/google.js` och offlinecache i `public/sw.js`.
