# Verifiering av språkväljarens placering

## Ändring

Inloggningsvyn använder nu en responsiv rad för språkväljaren ovanför ett centrerat innehållsområde. Innehållsområdets maxbredd och logotypens storleksregel är oförändrade. Språkväljaren ligger i normalt dokumentflöde; dess relativa position behålls så den befintliga dolda `select`-kontrollen för språkbyte fortsätter vara begränsad till väljaren.

Inloggnings- och autentiseringslogik har inte ändrats. Språken som stöds är svenska och spanska.

## Visuell kontroll

För varje bredd kontrollerades båda språkens vyer i Chrome. Språkväljarens och logotypens faktiska DOM-ytor mättes efter språkbyte och breddändring.

| Bredd | Språk | Språkväljarens underkant | Logotypens överkant | Fritt avstånd | Logotypbredd | Horisontellt spill |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
| 320 px | Svenska, Español | 98,4 px | 122,4 px | 24 px | 276 px | Nej |
| 360 px | Svenska, Español | 98,4 px | 122,4 px | 24 px | 316 px | Nej |
| 390 px | Svenska, Español | 98,4 px | 122,4 px | 24 px | 346 px | Nej |
| 430 px | Svenska, Español | 100 px | 124 px | 24 px | 386 px | Nej |
| 1440 px | Svenska, Español | 180 px | 204 px | 24 px | 410 px | Nej |

Vid datorbredd ligger väljaren vid sidans övre högra kant. Vid mobilbredd ligger den 30 px från den högra viewportkanten, med sidans befintliga 22 px inre marginal och 8 px responsiv indragning. Logotypens bredd matchar den tidigare layoutens tillgängliga innehållsbredd.

Språkbytet provades åt båda håll. Inloggningssidan visade respektive språk för rubrik, formulär, Google-knapp och länkar. Efter justering av väljaren försvann den 5 px horisontella överrullning som först uppstod när den befintliga osynliga `select`-kontrollen tappade sitt positioneringsankare.

## Automatiserat underlag

- `node --test test/login-language-layout.test.js`: 1 test godkänt.
- `npm run build`: godkänt. Vite rapporterade den befintliga varningen om ett JS-chunk över 500 kB.
- Fullständig releaseverifiering körs på slutlig commit enligt releaseflödet.

Regressionstestet säkerställer att språkvalet kommer före innehållsytan, att logotypen ligger efter det i normalt flöde, att sidytan är responsiv och att språkvalet inte återgår till fixerad eller absolut placering.

## Risk och avgränsning

`release:scope --from aad5ea6847eeee379e6386ed0cdf3f5dd98b8578` rapporterade normal risk utan särskilda riskorsaker. Omfånget var 1 commit, 4 filer, 96 tillägg och 24 borttagningar. Ändringen rör endast DOM-gruppering och CSS för inloggningspresentationen, layouttest och verifieringsanteckningar. Inga autentiserings-, behörighets-, beständiga data- eller backupflöden ändras.

Förhandsvisningen kördes lokalt på port 5190 och använde ett separat lokalt, skrivskyddat utloggat status-svar på port 4190. Den kopplades inte till PROD eller DEV:s databasskrivningar. Matrik DEV:s banner syntes i skärmbilderna.

Skärmbilder togs och granskades i webbläsaren för mobil- och datorformat. Browserverktygets säkerhetspolicy blockerade export till en lokal bildfil. Ingen alternativ webbläsarväg användes för att kringgå spärren; mått och resultat ovan är sparade som granskningsunderlag.
