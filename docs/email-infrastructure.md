# Transaktionell e-post

Matrik skickar serverbaserad e-post genom `sendTransactional` i `server/mail.js`. Brevo är vald leverantör i produktion. Mallen i `server/mail-template.js` skapar HTML och ren text på svenska eller neutral internationell spanska. Mallarna innehåller inga externa bilder eller spårningspixlar. Brevo-anropet begär dessutom att eventuell spårningspixel tas bort.

## Serverkonfiguration

Konfigurera i den privata miljöfil som läses av tjänsten, aldrig i Git eller klientbygget:

```text
MATRIK_MAIL_PROVIDER=brevo
MATRIK_MAIL_FROM_NAME=Matrik
MATRIK_MAIL_FROM_ADDRESS=noreply@matrik.se
MATRIK_BREVO_API_KEY=<hemlig nyckel>
MATRIK_EMAIL_REGISTRATION_ENABLED=false
```

Miljöfilen ska ha behörighet `0600` och ingå i `MATRIK_BACKUP_EXTRA_FILES`. Kontrollera att backupen återställs innan driftsättning. Logga aldrig värdet på nyckeln, anropshuvuden eller leverantörens felsvar. En Brevo-nyckel kan spärras och ersättas i Brevos SMTP & API-inställningar samt i miljöfilen om den misstänks ha röjts. Starta sedan om tjänsten.

## Leverantörsbyte

Anropande kontokod använder `sendTransactional({to, subject, html, text})` och behöver inte känna till leverantören. För SMTP, byt `MATRIK_MAIL_PROVIDER` till `smtp` och konfigurera `MATRIK_SMTP_HOST`, `MATRIK_SMTP_PORT`, `MATRIK_SMTP_USER`, `MATRIK_SMTP_PASSWORD` samt samma avsändarinställningar. Kontrollera avsändardomänens SPF, DKIM och DMARC för den nya tjänsten innan verkligt utskick. En annan HTTP-leverantör kan läggas som ny adapter i `server/mail.js` utan att ändra kontoflödena.

Brevos fria plan har en gräns på 300 utskick per dag. Brevo kan köa högst 1 000 transaktionella meddelanden när dagsgränsen nås. Adaptern gör inga aggressiva automatiska omförsök: nätverksfel, 5xx och 429 klassas som tillfälliga; 429 kan ge `retryAfterSeconds`. Andra API-fel blir ett generiskt, icke återförsökbart fel. Kontoflödena ger begripliga fel till användaren utan att visa leverantörssvar eller hemligheter.

Publik e-postregistrering och lösenordsåterställning ska vara avstängda tills respektive säkerhetsflöde är fullt verifierat. Engångskoder för känsliga kontoåtgärder hör till uppgift #47.

## Leveransprov

Kör vid behov `node --env-file=/sokvag/till/privat-miljofil scripts/send-test-email.js mottagare@example.com sv` och motsvarande med `es`. Skriptet bekräftar bara att Brevo accepterade meddelandet. Kontrollera även Brevos leveranslogg, mottagarens inkorg, avsändare, autentiseringshuvuden, HTML och ren text. Inkludera aldrig miljöfilen eller nyckeln i en rapport.
