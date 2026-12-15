## Klart och driftsatt

Inloggningssidan använder nu den nya beskurna, transparenta logotypen. Språkväljaren ligger kompakt i sidans övre högra hörn. Inloggningsknappen är mörkare ockra med vittextkontrast 5,37:1 och cirka 6 px större avstånd efter lösenordsfältet. Installationslänken är diskretare men behåller sin ikon och tryckyta. Favicon och autentiseringslogik är oförändrade.

Jag granskade sidan visuellt på skrivbord och vid 390 × 844 px mobilbredd, på svenska och spanska. Språkbyte fungerade, mobilen hade ingen horisontell överrullning och DEV:s testkonto kunde logga in och loggas ut. Slutverifieringen för produktionscommiten passerade: 251 av 252 tester (ett skippat), 20 backuptester, bygget och runtime-installationen. Vite rapporterade en varning om ett JavaScript-paket över 500 kB. DEV saknar Google OAuth-konfiguration, så dess knappflöde gick inte att prova; koden är oförändrad.

Originalcommiten `1c471aa` pushades till `codex/matrik-shopping-hierarchy`. För att hålla andra ändringar utanför PROD skapades releasegrenen `codex/login-page-release` direkt ovanpå den dåvarande produktionsrevisionen. Commit `cd4b7a5dd9dc4e660521f4d09ce45a3365c30859` driftsattes efter att en ny komplett backup verifierats; inga migreringar kördes. Hälsokontrollen och efterkontrollen passerade. PROD kör nu rent på den revisionen. DEV fortsätter med sin separata tjänst och databas.

Skärmbilderna från skrivbord och mobil visades i chatten, men webbläsarverktyget lämnade inte ut en lokal sökväg för att spara PNG-filerna i granskningsmappen.
