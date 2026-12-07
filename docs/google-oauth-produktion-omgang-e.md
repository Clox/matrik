# Matrik E: Google OAuth för produktionsdrift

Status 2026-12-07 17:30 CET: Google Cloud-projektet `matrik-production-login` har skapats utan kopplad betaltjänst. Dess OAuth-guide väntar på godkännande av Googles API-datapolicy. Den befintliga klienten i `matrika-514800` är oförändrad och försörjer fortfarande redaktionell Sheets/Drive-åtkomst samt inloggning på privata/lokala adresser. Inga produktionshemligheter har bytts. DNS-delegeringen till Cloudflare är aktiv och ägarskapet för `matrik.se` har verifierats i Google Search Console via TXT-post. Behåll posten för fortsatt verifiering.

## Beslut och skäl

Google [kräver skilda projekt för utveckling och produktion](https://developers.google.com/identity/protocols/oauth2/policies). För Matrik är en separat produktionsklient för vanlig inloggning också lämplig eftersom familjeinloggningen bara begär `openid`, `email` och `profile`, medan den redaktionella Google-anslutningen använder breda Sheets- och Drive-scopes. Det är en arkitekturåtgärd för att hålla familjens samtyckesskärm fri från redaktionella behörigheter; Google kräver inte i sig separata projekt bara för olika funktioner.

Koden väljer den nya klienten endast när callback-adressen har samma origin som `MATRIK_PUBLIC_ORIGIN`. Privat Tailscale-åtkomst och lokal utveckling fortsätter med den befintliga klienten och dess redan tillåtna callback-adresser. Redaktionell inloggning, tokenutbyte och tokenverifiering använder alltid den befintliga klienten. Ingen tokenfil skrivs om av kodändringen. Konton i Matrik identifieras med Googles `sub`, som enligt [Googles OpenID Connect-dokumentation](https://developers.google.com/identity/openid-connect/openid-connect) är unikt per Google-konto och ändras inte när e-postadress eller OAuth-klient byts. Hushåll och medlemskap är knutna till Matriks egna kontorader.

Den privata klienten i `matrika-514800` används också för redaktionell produktion och kan därför inte betraktas som en permanent utvecklingslösning. Projektet står i `Testing` och en ny redaktionell refresh token har fältet `refresh_token_expires_in`, ungefär sex dagar vid den senaste kontrollen. [Google anger sju dagars livslängd](https://developers.google.com/identity/protocols/oauth2) för refresh tokens som utfärdas för externa appar i Testing när de begär andra scopes än grundläggande identitet. Den redaktionella projektets produktionsstatus och eventuell verifiering behöver därför också lösas; en ny auktorisering kan krävas efter publicering. Bevara den gamla token tills den nya vägen är verifierad.

## Förberett i kod och på webbplats

- `MATRIK_LOGIN_GOOGLE_CLIENT_ID` och `MATRIK_LOGIN_GOOGLE_CLIENT_SECRET` är nya valfria hemligheter för den publika adressen. Gamla `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` eller `GOOGLE_CREDENTIALS_FILE` fortsätter gälla för redaktionell och privat åtkomst.
- Den nya offentliga informationssidan `/om/` beskriver Matrik utan krav på inloggning. Den länkar till `/integritet/`, som ska publiceras efter granskning av [integritetspolicyutkastet](integritetspolicy-utkast.md).
- Matriks befintliga symbol har exporterats som en kvadratisk PNG i `public/oauth-logo-120.png` för Googles Branding-formulär.
- Typsnitten levereras från Matriks egen webbserver i stället för att hämtas från Google Fonts i användarens webbläsare.
- Ett isolerat test bekräftar att offentlig inloggning och redaktionell inloggning får olika OAuth-klient-ID, och att den privata adressen behåller den gamla klienten. Hela sviten med separat testdatabas: 140 godkända, 0 misslyckade, 0 överhoppade. Produktionsbygget lyckas.

## Nästa steg

1. Slutför produktionsprojektets OAuth-guide efter användarens uttryckliga godkännande av Googles API-datapolicy. Välj `External`, men behåll Matriks serverbaserade familjetillåtelselista.
2. Skapa en webbklient i `matrik-production-login` med endast `https://matrik.se/auth/callback`. Lägg inte till privat Tailscale-domän i detta projekt; den gamla klienten hanterar den adressen.
3. Ange namn `Matrik`, verifierad domän `matrik.se`, fyrkantig logotyp, publik hemsida `https://matrik.se/om/`, granskad integritetspolicy `https://matrik.se/integritet/` och fungerande support-/utvecklarkontakt. Kontrollera om användningsvillkor behöver läggas till för den faktiska lanseringsformen.
4. Domänägarskapet är verifierat i Google Search Console. [Google kräver också en tillgänglig hemsida och integritetspolicy](https://developers.google.com/identity/verification/authentication-policy-compliance) för varumärkesverifiering. Publicera dem först med beslutade ansvarig, kontakt, rättslig grund och gallring.
5. Ändra publik OAuth Audience till `In production` och skicka in varumärkesverifiering. Google anger att [namn och logotyp visas för alla först efter verifiering](https://support.google.com/cloud/answer/15549049). Enbart statusändringen garanterar alltså inte ett helt varningsfritt flöde.
6. Efter backup och test, sätt den nya klientens ID/hemlighet i produktionsmiljön och prova att båda befintliga Google-konton får samma Matrik-konton och hushåll. Prova även redaktionell åtkomst och privat Tailscale-inloggning.
7. Ta därefter ställning till `matrika-514800`: fullborda dess Branding, domänverifiering och scopegranskning för den redaktionella anslutningen och publicera/verifiera projektet, eller migrera anslutningen till ett separat redaktionellt produktionsprojekt med kontrollerad omauktorisering. Skapa ett eget utvecklingsprojekt innan ny OAuth-utveckling körs utanför produktion.

Inget i dessa steg öppnar Matrik för fri registrering. Den serverbaserade tillåtelselistan ska ligga kvar tills ett separat lanseringsbeslut fattas. Låt även den gamla Google-testlistan vara kvar tills migrationen och redaktionella flöden är verifierade.
