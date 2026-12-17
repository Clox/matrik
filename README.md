# Matrik

För den beständiga lokala utvecklingsmiljön med PostgreSQL, testkonton, receptkatalog och Mailpit, se [utvecklingsmanualen](docs/utvecklingsmiljo.md).

> På datorn som även kör PROD ska du använda den separata DEV-tjänsten i utvecklingsmanualen. Den generella fristående installationen nedan konfigurerar inte DEV/PROD-separationen.

Lokal webbapp för familjens recept i Google Sheets och tryckbara matkort. Namnet uttalas **ma-TRIK** och anspelar på att vara rik på mat. Google Sheet är datakällan. Appen lagrar OAuth-token lokalt i `.local/token.json` och lägger inte recept, bilder eller exporter i repot.

## Kom igång (Linux)

Kräver Node.js 22 eller senare och ett Google-konto med åtkomst till receptarket och bildmappen.

1. Skapa ett projekt i [Google Cloud Console](https://console.cloud.google.com/). Aktivera **Google Sheets API** och **Google Drive API**.
2. Konfigurera OAuth consent screen. Vid testläge: lägg till ditt Google-konto som testanvändare.
3. Skapa en OAuth-klient av typen **Web application**. Lägg till exakt `http://127.0.0.1:4173/auth/callback` som authorized redirect URI. Om Matrik öppnas från en annan enhet via `MATRIK_HTTPS_ORIGIN`, lägg också till den adressen följd av `/auth/callback`, till exempel `https://din-privata-adress/auth/callback`. Båda adresserna måste registreras i samma OAuth-klient. Google accepterar loopback för lokal utveckling.
4. Kopiera `.env.example` till `.env`. Fyll i `GOOGLE_SPREADSHEET_ID` och `GOOGLE_DRIVE_FOLDER_ID` från adresserna till ditt ark och din bildmapp. Fyll i `GOOGLE_CLIENT_ID` och `GOOGLE_CLIENT_SECRET`. Alternativt kan du lägga nedladdad OAuth JSON i `credentials/` och ange dess absoluta sökväg med `GOOGLE_CREDENTIALS_FILE`.
5. Kör första gången:

```bash
npm install
./start-matrik.sh
```

Senare räcker det att köra `./start-matrik.sh` från projektmappen. Skriptet startar servern och öppnar rätt adress i webbläsaren. Om Matrik redan körs öppnar det den befintliga sidan. Vid ny start väljer skriptet installerad Node.js 22 via nvm om terminalen annars använder en äldre systemversion. Avsluta en server som skriptet startat med Ctrl+C i terminalen. Välj **Logga in med Google** och godkänn Sheets/Drive-åtkomst vid första starten. Om port 5173 används väljer Vite nästa lediga port. API-servern körs bara på `127.0.0.1:4173`. Du kan fortfarande använda `npm run dev` om du vill starta utan att öppna webbläsaren. För en färdig lokal byggning: `npm run build && npm start`, öppna sedan `http://127.0.0.1:4173`.

## Första kontrollen med M007

1. Öppna **M007 Tacos** i receptlistan. Kontrollera att namn, recept och de relationella ingredienserna kommer från Sheet.
2. Ändra exempelvis kortnamn eller en mängd. Båda kortsidorna uppdateras cirka 600 ms efter sista ändringen utan export eller Google-skrivning.
   Klicka på en kortsida för att se den större. I den förstorade vyn kan du växla mellan fram- och baksida och stänga med Escape. **Visa bleed**, **Visa trycklinjer** och **Visa kortgrafik** är oberoende granskningsval. När kortgrafiken är dold ser du enbart fotografiet med samma utsnitt. **Spara bild som PNG** och **Kopiera bild som PNG** följer förhandsvisningen. De vanliga knapparna under **Tryckfiler** innehåller alltid kortgrafiken och aldrig trycklinjer.
   Under **Inställningar** i sidomenyn kan du jämföra de tre framsidorna: semitransparent panel, text på bilden och svag lokal toning. Semitransparent panel är standardvalet. Inställningen gäller alla rätter, används också i PNG- och PDF-export och sparas i webbläsaren, utan ny kolumn i Google Sheet.
3. Välj **Spara i Sheet**. Läs om sidan eller kontrollera Google Sheet för att se att ändringen finns kvar.
4. Lägg till en förberedelse, fyll i typ, ledtid, tidpunktstyp och instruktion och spara. Kontrollera att en ny rad med M007 finns i `Rätt-förberedelser`. Testa även att ändra, inaktivera och ta bort raden. `Har förberedelser` i `Rätter` är en beräknad hjälpkolumn och uppdateras av Sheet när en aktiv förberedelse finns.
5. Exportera framsida, baksida eller A4 proof. Standardprofilen ger PNG i 822 × 1122 px och ett kort med 63 × 88 mm trim samt 3,175 mm utfall per sida. A4 proof placerar korten i faktisk fysisk storlek, på två sidor om en bred egen profil inte får plats sida vid sida; skriv ut i 100 %, utan sidanspassning.
6. Under kortförhandsvisningen finns **Bildvarianter** och **Beskärning för kortet**. Lägg till en bild som ny Drive-fil eller välj en befintlig variant. Valet sparas direkt i Google Sheet. Beskärningspanelen visar hela originalet och en ram för full exportyta inklusive bleed. Dra ramen, zooma med reglage/scrollhjul eller finjustera med piltangenterna. Den inre streckade ramen visar trimytan. DPI visas utifrån originalpixlarna och zoomning stannar innan upplösningen blir otillräcklig.

Systemadministratörer kan öppna **Redigera bildfokus** i receptvyn, välja bland befintliga bilder och justera fokus samt zoom. Miniatyrerna visas bara under redigering och när fler än en bild finns. Fokus och zoom sparas individuellt per originalbild; zoom begränsas till originalets 1:1-upplösning och den befintliga maxgränsen. **Spara** bekräftar hela utkastet, medan **Avbryt** lämnar tidigare bildval och beskärningar orörda. Receptlista, kalender, dagvy och receptvy använder appens bildval med gemensamt fokus. Inställningarna lagras i `.local/image-display.json`, separat från kortproduktionens bildval och beskärning i Sheet. Äldre fokusinställningar bevaras vid första sparandet i det nya formatet. Inga originalbilder kopieras. Säkerhetskopiera filen även vid flytt av installationen. Administrativ bildredigering kräver serverkontakt; senast synkroniserad katalog och cachade bilder fungerar fortfarande offline.

## Sheet-format och beteende

### Måltidsplan, inventering och inköp

Öppna **Måltidsplan**. Välj ett datum (ÅÅÅÅ-MM-DD), välj **Maträtt** eller **Dessert** och skriv kortnumret, till exempel `39` eller `1`. Maträtt är förvalt; `39` blir M039 och `1` blir D001 när Dessert är valt. Ledande nollor och fullständiga ID:n fungerar också; ett angivet M- eller D-prefix styr kategorin. Enter registrerar rätten, tömmer fältet och behåller fokus. **Skanna QR** fyller bara i kortnummer och korttyp; tryck själv på **Lägg till rätt** efter att du kontrollerat numret. Kameran kan vara öppen medan du registrerar flera kort. Om kameran inte kan öppnas visas **Läs QR från foto** som reserv. **Gå automatiskt vidare till nästa dag** är på från början och valet sparas i webbläsaren. Det går också att registrera flera rätter på samma dag, ångra senaste tillägget och ändra hushållets standardantal portioner. En rätt kan förekomma flera gånger, och varje tillfälle har eget datum, portionsantal, ingrediensval, kommentar och inköpsstatus. Under ett tillfälle kan du flytta, byta plats, kopiera eller byta recept samt spara en daterad erfarenhet.

I **Inventering och inköp** är standardurvalet alla kommande måltider som inte är färdighandlade. Välj ett datumintervall eller enskilda måltider om du vill begränsa urvalet. Matrik har högst en aktiv lista. Fler måltider kan läggas till senare utan att relevanta inventeringssvar försvinner. Bocka av **Finns hemma** för tillräcklig mängd. Då visas ett frivilligt mängdfält på raden: lämna det tomt om du bara vet att det räcker, eller skriv den exakta mängden du har. I fliken **Handla** betyder en avbockning att varan köpts. En exakt delmängd kan anges där också. Markeringar är sparade utkast tills du väljer **Bekräfta genomfört inköp**.

Du kan bekräfta ett delvis genomfört inköp. Återstående behov ligger kvar på samma lista. Gemensamma ingredienser fördelas i datumordning och en måltid blir färdighandlad när dess behov är täckt. Kalendern visar om dagens måltider är planerade, väntar på inköp eller är färdighandlade. En flytt ändrar inte i sig inköpsstatusen; en kopia får nytt behov. Om portionsantal eller ingrediensval ändras räknas behovet om.

**Inventera alla återstående måltider på nytt** finns direkt i inventeringsvyn, även när en lista redan är öppen. Du kan också välja färdighandlade rätter eller kontrollera en enda ingrediens. Delade ingredienser räknas då för alla återstående måltider, även de som tidigare var färdighandlade. Förflutna datum utesluts; för dagens rätter kan du ange vilka som redan lagats, och valet sparas för dagen. Inventeringen ger en ny bedömning av vad som finns hemma och räknar om den aktiva inköpslistan. Avbryt för att återställa den tidigare öppna listan. Bekräftade inköp ligger kvar i historiken; dagens tillagningsval är bara ett beräkningsantagande.

Servern sparar kalender, kommentarer, inköpshistorik och listor i ett revisionsstyrt PostgreSQL-aggregat per hushåll. Dator och mobil får samma plan när de tillhör samma hushåll. **Kopiera lista** ger en rad per vara som kan klistras in i Quire. **Dela** skickar samma återstående varor, utan rubrik, via enhetens delningsmeny när Web Share API finns. **Exportera text** sparar en textfil. Direkt Quire-API-export kräver en separat OAuth-anslutning och är inte installerad.

Google används för individuell inloggning med verifierat användar-ID. Varje webbläsare får en egen HTTP-only-session i `.local/sessions.json`. Serverns redaktionella Google-token ligger separat i `.local/editorial-token.json` och används endast för publicering av recept och bilder. Utloggning kontrollerar väntande ändringar och rensar lokal privat data. Hushållens data separeras med medlemskap och serverkontroller. Se [drift och migrering](docs/drift-omgang-d.md).

#### Offline i vardagsflöden

Efter att appen öppnats uppkopplad i en webbläsare med Service Worker-stöd sparas appskalet och senast hämtade status, receptkatalog och måltidsplan. IndexedDB ger en extra kopia av läsdata. Receptens miniatyr- och visningsbilder förbereds i bakgrunden; originalbilden hämtas när den öppnas. Tillgängliga recept, bilder, kalender och en redan förberedd inköpslista kan läsas offline när respektive data finns i enhetens cache. Avbockningar och exakta mängder i en befintlig inventering eller inköpslista lagras lokalt, visas direkt och synkroniseras när appen öppnas eller återfår serverkontakt. En konflikt om samma mängdfält kräver ett aktivt val mellan den lokala ändringen och serverns värde.

Alla vardagliga ändringar i måltidsplan, inventering, inköpslista, receptanteckningar, erfarenheter, personer, personliga omdömen och hushållets standardportioner sparas först i en beständig lokal kö. Det omfattar flytt, kopiering, byte, borttagning, ingrediensval, urval till inventering, skapande och utökning av listor, avbockningar, mängder, manuella varor samt delvis eller helt avslutade inköp. Gränssnittet uppdateras direkt och operationerna skickas i ordning när servern kan nås. Varje operation har ett beständigt ID så att ett avbrutet svar kan återförsökas utan dubbel registrering. Om samma uppgift ändras på en annan enhet pausas kön tills användaren väljer lokal ändring eller serverns värde. Den flytande synkroniseringsikonen är dold i normalläget och visas vid offlinearbete, synkronisering, väntande ändringar eller fel.

Personer läggs till under **Inställningar → Personer** och är fristående från hushållets standardportioner. I receptvyn kan varje person ge ett aktuellt betyg på 1–5 stjärnor och en valfri kommentar. Namnbyte behåller personens koppling till tidigare omdömen; arkivering behåller omdömen och historik. Praktisk Android-verifiering finns i [testprotokollet](docs/personal-ratings-android-verification-2026-12-05.md).

En första uppkopplad synkronisering krävs för att fylla lokal katalog och plan. Administrativa funktioner, kortproduktion, Google-synkronisering, inloggning och utloggning kräver serverkontakt. Originalbilder och recept som aldrig cachats kan också kräva nät. Matrik begär beständig lagring när webbläsaren stöder det, men om webbläsaren rensar lagringen behöver appen öppnas uppkopplad igen. Synkronisering när appen är helt stängd är inte garanterad. Installerade PWA:ers systembakåtknapp kan inte pålitligt användas för att stänga appen med ett andra tryck i alla Android-webbläsare; Matrik använder därför hierarkisk bakåtnavigation utan att fånga huvudvyn i en extra historikpost.

#### Starta automatiskt på Linux Mint

Kör från Matrik-mappen som din vanliga användare, med Node 22 eller senare. Stäng först en server som är startad manuellt i en terminal.

```bash
./start-matrik.sh --install-service
```

Det bygger webben, startar en systemd-tjänst och aktiverar daglig säkerhetskopiering via `matrik-backup.timer`. Tjänsten startas om vid oväntade fel. För start redan vid uppstart, även före inloggning, kör `loginctl enable-linger "$USER"`. Kör installationskommandot igen efter uppdatering för att bygga om och starta om tjänsten.

Den dagliga timern tar en verifierad backup av PostgreSQL och lokalt publicerade recept/bilder. Den veckovisa timern exporterar även redaktionellt Sheet och Drive-original. Backupkatalogen anges med `MATRIK_BACKUP_DEST_DIR`; standard är `.local/backups/complete/`. Läs [återställningsinstruktionen](docs/drift-omgang-d.md) före produktionsbyte.

En separat krypterad Restic-pilot till Google Drive och återställningsprov beskrivs i [backupinfrastrukturen](docs/backupinfrastruktur.md). Den nya externa vägen är ännu inte aktiverad i produktionens automatiska timerflöde.

#### Öppna på mobilen

För daglig utveckling på den här datorn använder du DEV, inte PROD-tjänsten. Installera och logga in på Tailscale på datorn och mobilen. Öppna `https://lenovard.tailc13527.ts.net:8444/` på mobilen; USB behövs inte. Adressen är privat för tailnet och DEV fortsätter lyssna lokalt på `127.0.0.1:5184`. Kontrollera tjänsten med `npm run dev:status` och Tailscale-routen med `tailscale serve status`. Starta DEV vid behov med `npm run dev:start`.

DEV kör sin egen databas och visar en orange DEV-markering. HTTPS ger en säker webbläsarkontext för kamera/QR; ge kameratillstånd för DEV-adressen när webbläsaren frågar. PWA-installationen får namnet **Matrik DEV**. `dev.matrik.se` har inte konfigurerats. Ändra inte PROD-tjänstens `.env` eller starta om `matrik.service` för att öppna DEV på mobilen. Se [utvecklingsmiljön](docs/utvecklingsmiljo.md) för portar, tjänster, dataseparation och publiceringsflöde.

### Ingredienser och alternativ

Under **Administration → Ingredienser** visas jämförpris och status i en kompakt tabell. Sök på namn eller ID och filtrera även saknade priser, omräkningsluckor och oanvända ingredienser. I detaljvyn kan referenspris och prisrelaterade enhetsomräkningar granskas och ändras; berörda recept kan öppnas direkt. Startvärden finns i `data/prices.json` och `data/price-measures.json`. Manuella ändringar sparas i `.local/prices.json` och `.local/price-measures.json` och ingår i daglig backup. Efter synk ligger båda i offlinekatalogen. Ungefärliga prisomräkningar påverkar inte inventering eller inköpssummering. Pris i recept och planering gäller använd ingrediensmängd, inte kostnaden för hela förpackningar. Se [prisunderlaget](docs/prisunderlag-2026-12-06.md) och [fem detaljerade receptspecifikationer](docs/prisspecifikation-2026-12-07.md).

Kortets ingredienstabell visar endast standardråvaran. Granskade alternativ kan väljas i måltidsplanen. `Rätt-ingrediensalternativ` är en valfri Sheet-flik med kolumnerna `Rätt-ID`, `Standard-ingrediens-ID`, `Alternativ-ingrediens-ID`, `Basmängd`, `Enhet`, `Skalningstyp`, `Avrundning`, `Inköpsenhet`, `Förpackningsstorlek`, `Inköpsnotering`, `Tillagningsanpassning` och `Valbar`. En rad får `Valbar = Ja` först när alternativets mängd och metod är kontrollerade. Alternativets ingrediens-ID måste finnas i `Ingredienser`; standard-ID:t måste finnas i receptets relationer. Ändra eller ta inte bort en standardrelation med registrerade alternativ via receptredigeraren utan att först migrera alternativraderna kontrollerat.

Inköpslistan omfattar planerade recept och deras valda ingrediensrader. Gemensamma varor summeras när namn och enheter är jämförbara; g/kg och ml/cl/dl/l/msk/tsk kan räknas om. Hela enheter avrundas för varje recept före summering. Om arket har en entydig numerisk förpackningsstorlek visas ett beräknat antal förpackningar; annars visas behovet i receptets enhet tillsammans med inköpsenhet och inköpsnotering. Varje vara visar vilka rätter mängden kommer från.

Installera `zbarimg` (på Debian/Ubuntu: paketet `zbar-tools`) för automatisk QR-kontroll och `zip` för nedladdning av ett helt paket från appen. Klicka **Hela kortleken** under tryckfiler för att generera ett privat paket med valt format och hämta ZIP när det är klart. Alternativt kör `npm run print:deck -- --format poker --out .local/print/poker` eller `npm run print:deck -- --format tarot --out .local/print/tarot`; `--expected 62` kan läggas till som extra antalskontroll. Välj en ny utdatakatalog per körning. Alla aktiva recept tas med automatiskt. Varje kort får en framsida och baksida med samma ordningsnummer och ID, plus `manifest.json` med format, bildbeskärning, effektiv foto-ppi, kontrollsummor och eventuella tarotundantag samt `checklista.csv`. Exporten stoppar vid saknad bild, otillräcklig fotoupplösning utan undantag, layoutfel, oläslig QR-kod eller ändringar i arket under körningen. Korten rasteriseras direkt från SVG och originalbilder i formatets slutliga pixlar. Förhandsgranska och provskriv i 100 % före beställning.

## Recepttyper och måltidsplan

Receptsamlingen kan filtreras på **Maträtter**, **Desserter** eller **Alla recept**. Maträtter är standardläget. Recept-ID:n som börjar på `M` behandlas som Maträtt och `D` som Dessert; en eventuell kolumn `Recepttyp` i `Rätter` läses också. Nuvarande Google Sheet saknar den kolumnen, och ingen schemamigrering behövs för att lägga till D-recept. Samma ingrediensregister, relationer, taggar, förberedelser och bildlänkar används för båda typerna.

Recept med status `Arkiverad` döljs i vanlig bläddring, nya måltidsplaner och tryckexport. Den tidigare arkiverade M039-rätten är borttagen och ID M039 tillhör nu Kåldolmar. Äldre länkar och QR-koder med M039 leder därför till Kåldolmar. QR-koden innehåller bara recept-ID:t och öppnar inte appen automatiskt i en vanlig kameraskanner.

## Säker receptimport

Importen använder det aktuella Google Sheet som enda bestående receptkälla. Ett receptförslag är en tillfällig JSON-fil med `version: 1` och `recipes`, där varje rätt har namn, 4 basportioner, aktiv/total tid, fullständigt recept, kortrecept, taggar och ingredienser med mängd, enhet, skalning och avrundning. Alternativa råvaror anges som `alternatives` på en ingrediensrad. Förslagsfiler och rapporter måste ligga i den Git-ignorerade `.local/`-mappen; lägg inte recept, credentials eller bilder i Git.

Kör `npm run import:dry -- .local/import/recipes.json` för att läsa arket och skapa två lokala rapporter: en med varje föreslagen celländring och en läsbar receptsamling. Kommandot ändrar **ingenting** i Sheet eller Drive. Ange `"type": "Dessert"` på dessertförslag; importen tilldelar nästa lediga D-ID. Maträtter får M-ID. Ett angivet `id` måste matcha den säkra tilldelningen. Importen kontrollerar ID-krockar och namnlikheter samt återanvänder kända ingredienser. Om två olika rätter får en möjlig namnträff kan förslaget ange `distinctFrom: ["M005"]` efter manuell granskning; ett okänt ID eller en annan möjlig dubblett stoppar fortfarande importen. Befintliga ingrediensrelationer skyddas som standard. Med `mode: "replace"` på ett recept kan mängder och andra värden i relationerna uppdateras när ingrediensernas namn och ordning är desamma; borttagning och namnbyte kräver manuell granskning.

Först efter granskning kan en plan tillämpas med `npm run import:apply -- .local/import/recipes.json --confirm PLAN-ID`. Kommandot läser arket på nytt och kräver exakt samma plan-ID, skapar en säkerhetskopia av hela arket i Drive och en privat lokal snapshot innan det skriver. Saknade portionsformler på **nya tomma rader** tas med som egna celländringar i dry-run och kopieras från en befintlig formelmall med fasta referenser bevarade. Befintliga formler och andra ifyllda celler skrivs inte över. Därefter verifieras att samma import ger noll nya receptändringar. Bildimport ingår inte i detta flöde. Bilduppladdning i redigeraren skapar en ny Drive-fil och lägger till den som ny bildvariant; befintliga bildfiler skrivs inte över. `Kortrecept` läggs till som en kolumn i `Rätter` först vid en godkänd import om den saknas.

Källkoden finns på [github.com/Clox/matrik](https://github.com/Clox/matrik) och den lokala projektmappen heter `matrik`. En lokal kompatibilitetslänk från den tidigare sökvägen `matrika` kan finnas kvar för äldre verktygsinställningar. Google Cloud-projektets tekniska ID `matrika-514800` är oföränderligt; dess visningsnamn och OAuth-appens namn är Matrik.

Tallriksikonen används som favicon (`public/favicon.svg`) och som större märke i appen (`public/brand-mark.svg`). De tidigare ikonförslagen kan jämföras på `/favicon-ideas.html` när appen körs lokalt.

## Säkerhet och lokal data

Publicerade recept och originalbilder lagras i `.local/published/`. Normal receptvisning kräver inte en fungerande redaktionell Google-koppling. Vid en godkänd publicering uppdateras lokala recept från Google Sheets och bilder från Drive. Servern skapar WebP-varianter för miniatyr och visning; Service Worker cachar bilder och annan läsdata för offlineanvändning. Administrativa ändringar kräver serveråtkomst och kan kräva Google.

`.env`, `credentials/`, `.local/`, exporter och bildfiler ignoreras av Git. API-servern lyssnar endast på loopback, och ändringar kräver en lokal CSRF-nyckel. OAuth-token sparas med filrättighet `0600`. Kör inte appen som en publik server. Kontrollera `git status` innan du committar och lägg aldrig in familjedata eller genererade kort manuellt.

## Tester

`npm test` provar Sheet-mappning inklusive förberedelser, mängdskalning, kortvalidering och PNG-rendering i tryckstorlek. `npm run build` kontrollerar frontend. Ett riktigt end-to-end-test mot Google kräver dina privata OAuth-uppgifter och tillgång till arket; de följer inte med repot.

## Mängdhantering

Mängdmodell, registergranskning och verifiering beskrivs i
[granskningsunderlaget för omgång 2](docs/granskning-mangder-omgang2-2026-12-17/ARKITEKTUR.md).
