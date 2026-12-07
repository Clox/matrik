# E-postinloggning och kontometoder

Status: koden är byggd och provad mot en isolerad återställning av produktionsdatabasen. Vanlig e-postregistrering är avstängd tills transaktionell e-post är installerad och verkliga leveransprov har passerat. Google-inloggning och den nuvarande familjeåtkomstlistan fortsätter att gälla.

## Datamigrering

`003_login_methods.sql` behåller alla `accounts.id`, hushåll, medlemskap, personkopplingar och omdömen. `google_sub` blir valfritt; ett konto kan ha `password_hash` och/eller `google_sub`. Verifierade e-postadresser är unika. Icke verifierade anmälningar finns endast som tidsbegränsade poster i `auth_tokens` och kan därför inte reservera en adress permanent. Testkonton markeras separat och kan avaktiveras.

Befintliga sessioner med Google-`sub` stöds under övergången; nya sessioner använder alltid internt konto-ID. Sessioner roteras vid inloggning och återkallas vid lösenordsåterställning. Lösenord hashas med Argon2id. Återställnings- och verifieringstokens genereras med kryptografiskt säker slump och lagras som SHA-256-digest. Använda tokens och konkurrerande registreringar skyddas med transaktioner och unika index. Muterande autentiserade API:er kräver sessionens CSRF-token.

## Drift och återställning

1. Ta en verifierad komplett backup före produktionsmigrering: `systemctl --user start matrik-backup.service`, följt av kontroll av `Result=success` och manifestet i backupkatalogen.
2. Bygg och kör tester i separat arbetskatalog och databas. Kör sedan `npm ci`, `npm test`, `npm run build`, `npm run db:migrate` i permanent produktionsinstallation. Behåll befintlig systemd-konfiguration och starta om `matrik.service`.
3. Verifiera Google-inloggning, interna konto-ID:n, hushållsisolering och befintlig PWA. `MATRIK_EMAIL_REGISTRATION_ENABLED` ska vara `false` tills e-postleverans är verifierad.
4. Vid fel: stoppa tjänsten och tunneln, återställ den verifierade `database.dump` samt `files.tar.gz` enligt `docs/drift-omgang-d.md`, återställ tidigare kodrevision och starta tjänsterna igen. Enbart kodnedrullning efter migrering är inte ett fullständigt återställningsförfarande eftersom gammal kod kräver `google_sub`.

Administrativa testkonton skapas lokalt via `node --env-file=.local/prod-runtime.env scripts/admin-accounts.js create testadress@example.com --approve` i produktionskatalogen. Skriptet skapar ett vanligt lösenordskonto med verifierad adress och lägger bara detta konto-ID i familjens åtkomstlista. Ett slumpgenererat lösenord skrivs endast i en lokal fil med rättighet 600. `list` visar testkonton; `disable UUID --approve` avaktiverar kontot och återkallar sessioner. Ingen av dessa åtgärder skapar hushåll eller familjeadministratörsrätt. Ta bort lösenordsfilen efter att kontot överförts säkert till den som testar.

## Transaktionell e-post och DNS

Nuvarande publika DNS för `matrik.se` har MX `smtp.rzone.de`, DMARC `v=DMARC1;p=reject;` och en äldre `_domainkey`-post. Apex saknar SPF och någon avsändarspecifik DKIM-post för ny tjänst är inte installerad. Befintliga MX- och mottagningsposter ska bevaras tills en aktiv brevlåda eller vidarebefordran uttryckligen har konfigurerats. Den privata Gmail-adressen ska inte användas som avsändare.

Brevo Free är en möjlig långsiktig SMTP-tjänst för denna lilla installation: dess publika plan anger 300 e-postmeddelanden per dag och SMTP-stöd. Enligt Brevos [SMTP-anvisning](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP) används `smtp-relay.brevo.com`, användarnamn och en särskild SMTP-nyckel; port 587 rekommenderas i [portguiden](https://help.brevo.com/hc/en-us/articles/10905415650322-Which-SMTP-port-should-I-use-Port-587-465-or-2525). Kontot kan behöva separat aktivering för transaktionell e-post enligt [Brevos felsökningsguide](https://help.brevo.com/hc/en-us/articles/115000188150-Troubleshooting-Issues-with-Brevo-SMTP). Ingen tjänst har beställts eller konfigurerats ännu.

När ett avsändarkonto finns ska domänen autentiseras med tjänstens exakta TXT- och DKIM-poster i Cloudflare. Brevos [domänguide](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC) anger att standard-SMTP normalt inte kräver ett nytt SPF- eller MX-record för domänautentisering; DKIM och en enda korrekt DMARC-post är viktiga. Den befintliga DMARC-policyn ska granskas innan ändring, och eventuellt SPF-record ska bara läggas till efter verifiering av den verkliga avsändarens `Return-Path`. Dubbel SPF eller dubbel DMARC är inte tillåtet. Testa sedan verifiering, återställning, leverans, DKIM/SPF/DMARC-alignment och felvägar med riktiga brevlådor. Aktivera först därefter `MATRIK_EMAIL_REGISTRATION_ENABLED=true`.
