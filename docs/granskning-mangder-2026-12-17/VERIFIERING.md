# Verifiering

## Automatiskt

Den isolerade DEV-profilens PostgreSQL-körning omfattar befintliga tester och nya tester för enhetsomvandling, delbara varor, köp efter lageravdrag, förpackningar, kostnad, portionsändringar och tvåspråkiga mängdreferenser. Full testsvit godkändes med 288 av 288 tester. 27 backuptester och bygget godkändes. Migration 008 kördes på den isolerade DEV-databasen. En ändrad profil aktiverades och återställdes genom en ny version. En inaktuell revision avvisades med HTTP 409.

Katalogjämförelsen omfattar 190 ingredienser, 76 recept och 2 436 portionsberäkningar. REGISTER.md listar enheter, tilldelningar och granskningsfrågor. JAMFORELSE.md redovisar skillnader per recept. Jämförelsen är skrivskyddad och använder den publicerade DEV-katalogen.

## Webbläsare

Chrome testades vid 1440 × 950, 1024 × 768, 768 × 1024, 390 × 844 och 320 × 700. Ingen horisontell överströmning upptäcktes i receptvyn. Desktop och liggande surfplatta kontrollerades vid 1024 × 768. Skärmbilderna är PNG i faktisk upplösning.

Recept öppnades, portioner ändrades, mängder kontrollerades och portionsantalet följde med till planeringen. Språkbyte bevarade portioner och avbockning. Administrationens simulering provades med gul lök och lager. Två recept lades till i ett syntetiskt hushåll. Inventering med delmängd, inköpslista och historik kontrollerades. En efterföljande portionsändring verifierades via webbläsarens API-anrop och lämnade historiken oförändrad med ett nytt öppet behov.

DEV-markeringens placering och receptvyn kontrollerades i desktop och mobil. Ingen konsolavvikelse observerades i språk- och simuleringsflödet. Alla 76 receptbilder svarade med giltig bildtyp i DEV. Google-inloggning och extern redigering ingick inte i kontrollen.

## Begränsningar

Quire 83, 64 och 81 krävde inloggning i föregående granskning. Förstudien och uppdragsbeskrivningen användes som underlag. Registergranskningen visar 30 poster med flera familjer eller saknad standardenhet. De kräver fortsatt redaktionell bedömning. Instruktionerna för M001 och M002 är delvis strukturerade. Övriga fritextmängder kräver granskning före konvertering.

## Etapper

A och B är genomförda. C omfattar versionslagring, administration och simulering. D omfattar automatisk registergranskning och säkra profilval med kvarstående frågor i REGISTER.md. E och F är integrerade med befintliga kvitton och revisionskontroll. G stöder strukturerade referenser med två delvis konverterade recept. H omfattar tester och webbläsarkontroll. Fullständig redaktionell konvertering och godkännande av osäkra omräkningar återstår.
