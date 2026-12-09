# Säker utveckling av Matrik

Innan ett nytt utvecklingsuppdrag påbörjas ska Codex:

1. Kontrollera aktuell arbetskatalog, Git-branch, HEAD och remote.
2. Kontrollera vilken revision produktionen faktiskt kör, inklusive tjänstens arbetskatalog.
3. Hämta aktuell information från GitHub och kontrollera eventuella nyare relevanta ändringar på remote.
4. Säkerställa att utvecklingsgrenen innehåller den senaste driftsatta produktionsrevisionen.
5. Identifiera och bevara ocommittade ändringar.
6. Säkerställa att den befintliga testsviten finns kvar.

Om arbetsversionen är äldre eller avviker från produktionen ska skillnaden redas ut innan implementationen fortsätter. Använd aldrig en äldre lokal checkout som utgångspunkt enbart för att den råkar vara den öppnade arbetskatalogen.

Inför driftsättning ska Codex på nytt kontrollera att inga senare produktionsändringar skrivs över eller förloras. Bevara produktionsdata och verifiera komplett backup och återställning enligt driftinstruktionerna.

## Granskningsunderlag vid leverans

För varje kommande utvecklingsuppdrag ska Codex samla relevant granskningsunderlag i en tydligt namngiven mapp med högst 20 filer totalt. Ta med relevanta bilder när layout eller visuellt beteende ändras, gärna både desktop och mobil. Återanvänd gärna skärmbilder som tagits under verifieringen, om de håller tillräcklig kvalitet.

Spara skärmbilder som PNG utan förlustkomprimering. Ta desktopbilder i tillräckligt hög faktisk upplösning för att text och detaljer ska vara skarpa vid normal visning; använd gärna högre enhetspixeltäthet när bilden tas. Kontrollera bildmått och läsbarhet i originalstorlek före leverans. Förstora inte en suddig eller lågupplöst bild som ersättning för en ny skärmbild.

Visa normalt bara ett språk i bilderna, i regel svenska. Ta med bilder från ett annat språk när de visar en särskild skillnad, en möjlig layoutavvikelse eller något annat som behöver granskas. Lägg också relevanta rapporter i samma mapp.

Spara även det slutliga svaret i mappen som `SVAR.md` innan svaret skickas i chatten. Använd Markdown så att rubriker, listor, tabeller, länkar och annan formatering bevaras. Filen ska innehålla samma sakuppgifter som svaret i chatten och räknas in i gränsen på 20 filer. Kontrollera filantalet och länka till mappen och `SVAR.md` i slutsvaret.
