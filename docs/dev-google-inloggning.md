# Google-inloggning i DEV

DEV visar alltid samma Google-knapp som PROD. Utan privat Google-konfiguration visar knappen ett informationsmeddelande. Direktinloggningen med syntetiska testkonton finns i DEV-menyn.

## Rekommenderad adress

Befintlig privat Tailscale-adress kan användas om Google accepterar och tillåter domänen för OAuth-klienten. Google kräver en exakt registrerad redirect-URI och en domän som ni äger eller har tillstånd att använda. Tailscales HTTPS-certifikat bevisar inte ägarskap i Googles domänverifiering.

För långsiktig drift rekommenderas `https://dev.matrik.se`. Behåll privat åtkomst med Tailscale. DNS för namnet kan hanteras i ett privat DNS-system för tailnet eller med en DNS-post som pekar på serverns Tailscale-adress. Använd en separat HTTPS-proxy bunden till Tailscale-gränssnittet och ett certifikat för namnet, exempelvis utfärdat via DNS-01. Begränsa åtkomst med tailnetets regler och kontrollera att ingen publik lyssnare skapas. Tailscale Serve för sitt `.ts.net`-namn utfärdar inte automatiskt certifikat för `dev.matrik.se`.

Proxyn behöver vidarebefordra till DEV-webben och bevara värdnamnet. Den befintliga PROD-adressen och dess proxy ska lämnas orörda. Kontrollera DNS, TLS och åtkomst från både tailnet och en extern anslutning innan adressen används. Inga DNS-, certifikat- eller Google Cloud-ändringar har gjorts här.

## Manuella steg

1. Skapa ett separat Google Cloud-projekt för Matrik DEV.
2. Konfigurera Google Auth Platform, Branding och Audience. Välj External och Testing om kontona ligger utanför en gemensam Workspace-organisation. Lägg till testanvändarna.
3. Skapa en OAuth-klient av typen Web application. Registrera exakt `https://dev.matrik.se/auth/callback` som Authorized redirect URI när adressen är klar. För direkt användning av Tailscale-adressen registreras i stället dess exakta HTTPS-adress inklusive port och `/auth/callback`, om Google godkänner domänen.
4. Verifiera den ägda domänen i Google Search Console om Google kräver det. Ange endast `https://dev.matrik.se` som JavaScript-origin om en framtida klientintegration behöver den. Nuvarande serverbaserade flöde använder redirect-URI.
5. Skapa den privata filen `~/.matrik-development/google-login.json` med rättigheter 0600 och använd värdena från DEV-klienten. För en separat arbetskopia används dess egen `MATRIK_DEV_HOME` i stället. Lägg aldrig hemligheter i Git eller chatten.

Filens format visas med platshållare.

```json
{
  "origin": "https://dev.matrik.se",
  "clientId": "DEV_CLIENT_ID",
  "clientSecret": "DEV_CLIENT_SECRET",
  "allowedEmails": ["approved-test-user@example.org"]
}
```

Starta om enbart DEV-tjänsten när privat DNS, TLS och klienten är klara. Kontrollera inloggning med godkänd och icke godkänd användare. Om filen saknas visas informationsmeddelandet vid tryck på Google-knappen.

## Säkerhet

Servern använder endast DEV-klienten för inloggning och begär `openid email profile`. Verifierad e-post och en matchning i den privata listan krävs innan konto kopplas eller session skapas. Googles Testing-läge kan undanta grundläggande identitetsskop från testlistans begränsning, så Matrik kontrollerar alltid sin egen lista. Befintliga sessioner kan fortsätta tills de avslutas. Vid återkallelse behöver även berörda DEV-sessioner avslutas.

DEV använder sin egen databas, applikationsroll, sessionsfil och privata datakatalog. Startskriptet rensar ärvda Matrik- och Google-variabler och hindrar inläsning av projektets `.env`. Redaktionell Drive- och Sheets-åtkomst förblir separat och får inga PROD-token.

Se [Google OAuth för webbservrar](https://developers.google.com/identity/protocols/oauth2/web-server), [domänverifiering](https://developers.google.com/identity/verification/authentication-verification) och [Googles information om testanvändare](https://support.google.com/cloud/answer/15549945).
