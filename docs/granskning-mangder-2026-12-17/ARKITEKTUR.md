# Mängdhantering

## Beräkningskedja

`shared/quantity-engine.js` läser grundmängden utan att ändra receptet. Decimaler och portionsförhållanden behandlas som rationella tal vid skalning och exakta enhetsbyten. Resultat vid modulgränsen är tal med högst 14 signifikanta siffror. Praktisk avrundning sker enligt profilen. Grundportionerna återger originalmängden.

`shared/shopping-list.js` normaliserar praktiska mängder, grupperar på ingrediens-ID och enhetsfamilj och behåller källraderna. Godkända omräkningar med källa kan förena familjer. Övriga familjer förblir separata och får en granskningsnotis. `shared/meal-plan.js` drar av registrerad täckning i basenheter. Först därefter avrundas inköpsförslaget. Ett föreslaget överskott läggs inte automatiskt i lager. Förpackningsstorlek hanteras separat när den kan tolkas entydigt.

`shared/pricing.js` använder samma enheter och praktiska receptmängd. Inköpsuppskattningen använder återstående behov och köpsteg. Saknade priser och omräkningar redovisas som luckor. Äldre prisbaserade uppskattningar behålls och märks som uppskattade.

## Standardprofiler

| Profil | Regel |
| --- | --- |
| exact, precision | Ingen praktisk avrundning. |
| half | Närmaste halva, högst 15 procent avvikelse och minst 0,5. |
| quarter | Närmaste fjärdedel, högst 12 procent avvikelse och minst 0,25. |
| whole | Uppåt till hela enheter, även utanför toleransen. |
| egg | Halva ägg med högst 5 procent avvikelse. Desserter använder precision. |
| weight | 5 g, högst 2 procent avvikelse. |
| liquid | 5 ml, högst 2,5 procent avvikelse. |
| oil | 25 ml, högst 2 procent avvikelse. |
| spice | 1,25 ml, högst 10 procent avvikelse. |

När avrundningssteget inte ryms inom toleransen behålls den exakta mängden. Nollresultat från avrundning används aldrig för en positiv mängd. Vikt, volym och antal är separata familjer. Klyftor, skivor och olika förpackningar har egna familjer. Måtten g/kg, ml/cl/dl/l och krm/tsk/msk har exakta faktorer.

Ingrediens- och receptundantag finns i konfigurationen. Tilldelade profiler används när enheten är kompatibel. Övriga rader får enhetsbaserad vikt-, vätske- eller exakt profil. Säker klassificering av styckvaror, ägg, kryddor och olja framgår av REGISTER.md och standardkonfigurationen. Osäkra vikter per styck och volymer per förpackning har inga nya antagna faktorer.

## Administration och lagring

Migration 008 lägger till en separat tabell för konfigurationsversioner. Den ändrar inga recept, hushåll, priser eller kvitton. Administratören kan redigera profiler, tilldelningar, receptundantag och källbelagda omräkningar, simulera mängder och granska ändringar före aktivering. Aktivering kräver aktuell revision och lagrar en ny version. En tidigare version kan läsas in som utkast och aktiveras som en ny version.

Vid återgång av regler väljs tidigare version i administrationen. Historiska kvitton skrivs inte om. Vid portionsändring bevaras täckning i basenheter och endast kvarvarande behov öppnas. Befintlig revisionskontroll och operations-ID skyddar samtidiga ändringar och återspelning.

## Instruktioner

`shared/instruction-quantities.js` stöder hel mängd, andel, uttrycklig delmängd, återstående mängd och fast mängd. Delmängder valideras mot den praktiska mängden. Svenska och spanska använder samma referenser. Endast verifierade mängdträffar i M001 och M002 har strukturerats i standarddata. Övrig text behålls och markeras för granskning. Vid ändrad källtext faller visningen tillbaka till originaltexten.
