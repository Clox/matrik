# Matrik – visuell och teknisk finputsning

- Den fristående tallriken har tydligare kant och skugga. M:ets mitt bevarar originalpixlarna. Den kompletta ljusa logotypen är oförändrad.
- Den mörka logotypen är härledd genom selektiv färgändring av originalets gröna bokstäver. Den bifogade AI-redigerade bilden användes som referens. Tallrik, alfa, proportioner och guldfärgad kniv bevaras. Sidomenyn använder originalets bokstavsformer och bestick. Smala skärmar använder tallrikssymbolen.
- Appvyn ligger kvar medan Om Matrik eller Integritetspolicy visas i ett separat dokument. Återgången återanvänder vyn och dess formulär utan ny appstart. Informationssidorna fungerar även fristående. Vid direkt öppning eller omladdning av en informationssida finns ingen tidigare appvy i minnet, så återgången startar appen normalt.
- Grundfärg, typografi och logotyp finns i den första HTML-renderingen. Svenska och spanska starttexter stöds. Resursversioner, service worker och ikoner har uppdaterats. DEV:s orangebruna systemfärg och PROD:s gröna färg är fortsatt separata.
- 273 regressionstester och 27 backuptester passerade före den sista mindre justeringen. Bygget lyckades med en storleksvarning. Slutlig revision verifieras med full testsvit och byggkontroll efter commit.
- Chrome granskades på desktop och med mobil skärmstorlek. Visuell start fångades innan JavaScript laddats. Med aktiv service worker kontrollerades återgång med utfällt formulär, språkbyte och webbläsarens bakåtknapp. Testinloggning och mörk logotyp granskades. Den anslutna Android-enheten var låst vid kontrollen. Installerad Android-PWA kunde därför inte verifieras fysiskt.
- Ändringarna är avsedda för DEV. Ingen push eller produktionsdriftsättning har gjorts.
