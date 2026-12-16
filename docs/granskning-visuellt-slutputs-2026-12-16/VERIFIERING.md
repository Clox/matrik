# Visuell slutputs

- Desktop visar planering och inventering i vänsterkolumnen och mobil inköpslista till höger.
- Mobil visar planering, inventering och inköpslista i den ordningen. Inventeringen har en mobilfångst för läsbarhet.
- Bildtexter och bildalternativ är språkvisa. Webbversionerna är WebP och laddas vid behov.
- Kortstapeln har 24 CSS-pixlar extra marginal nedåt på mobil. Kortens skuggor, kanter och geometri är oförändrade.
- Bildgenerering och beskärning beskrivs i [demobilder](../demobilder-om-matrik.md).

## Kontroller

Chrome granskades på 1440 × 1000 och 390 × 844 CSS-pixlar med dubbla enhetspixlar, på svenska och spanska. Bildladdning, språkval, ordning, tre kort och avsaknad av horisontell överströmning kontrollerades. Digitalavsnittet granskades visuellt i båda lägena.

263 regressionstester och 27 backuptester passerade. Produktionsbygget lyckades med den tidigare storleksvarningen. `git diff --check` passerade. Ingen produktionsdriftsättning utfördes.

## Skärmbilder

- [Svenska desktop](sv-desktop.png) · [Svenska mobil](sv-mobil.png)
- [Spanska desktop](es-desktop.png) · [Spanska mobil](es-mobil.png)
- [Bildrättigheter](BILDRATTIGHETER.md) · [Bildinventering](BILDINVENTERING.csv)
