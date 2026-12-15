## Klart i DEV

Inloggningssidan använder nu den nya beskurna, transparenta logotypen. Språkväljaren ligger kompakt i sidans övre högra hörn. Inloggningsknappen är mörkare ockra med vittextkontrast 5,37:1 och cirka 6 px större avstånd efter lösenordsfältet. Installationslänken är diskretare men behåller sin ikon och tryckyta. Favicon och autentiseringslogik är oförändrade.

Jag granskade sidan visuellt på skrivbord och vid 390 × 844 px mobilbredd, på svenska och spanska. Språkbyte fungerade, mobilen hade ingen horisontell överrullning och DEV:s testkonto kunde logga in och loggas ut. `npm run build` och `git diff --check` lyckades. Bygget visar fortfarande Vites varning om ett JS-chunk över 500 kB. DEV saknar Google OAuth-konfiguration, så dess knappflöde gick inte att prova; koden är oförändrad.

PROD är fortfarande på revision `bdb01461e1a082f84f32eb9de6390fae271cb6d6`. Inget har driftsatts i PROD. Skärmbilderna från skrivbord och mobil visades i chatten, men webbläsarverktyget lämnade inte ut en lokal sökväg för att spara PNG-filerna i granskningsmappen.
