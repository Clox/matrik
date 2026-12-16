# Verifiering

## Miljö

Den ordinarie DEV-tjänsten på port 8444 lämnades orörd. Testerna använde en separat DEV-profil, PostgreSQL-databas, Mailpit och publicerad receptkatalog. Webben kördes på 127.0.0.1:32584 och API:t på 127.0.0.1:32583. För PWA-test användes tillfälligt privat Tailscale HTTPS på port 8448. Den routen har tagits bort.

Den aktiva PROD-tjänstens arbetskatalog och revision kontrollerades med `prod:status`. Den kanoniska grenen `origin/codex/matrik-development` innehåller PROD-revisionen och har två senare dokumentationscommittar. Den tidigare öppnade shopping-grenen och PROD har 17 respektive 36 unika committar före uppgiftens ändringar. Ingen sammanföring med shopping-grenen gjordes.

## Kontroller

- Desktop i Chrome med 1440 × 900 och dubbla pixeltätheten samt mobil emulering.
- Direkt testinloggning som testmedlem i isolerad databas. Ingen överlappning med sidhuvudets interaktiva element vid desktopkontrollen.
- Svenska och spanska publika sidor öppnades på desktop med API- och auth-anrop blockerade.
- Android via USB på loopback och trådlös Android via privat HTTPS. Båda språken och båda sidorna öppnades i Chrome.
- Installerad WebAPK på den trådlösa enheten verifierades med `display-mode: standalone`. Båda språken och sidorna öppnades. Skärmbilder visar PWA-menyn och systemnavigeringens färg.
- Android-anslutningar, tillfälliga testinstallationer och den privata testvägen städades efter kontrollen. Den ordinarie DEV-tjänsten och PROD ändrades inte.
- Full PostgreSQL-testsvit och produktionsbygge genomfördes. Nya tester täcker DEV:s Google-tillåtelselista och fristående publika sidor, inklusive service workerns nätfel.
- Google-flödet med verkliga klientuppgifter och Androids återgång efter Google OAuth återstår tills användaren konfigurerat klient och adress.

Skärmbilderna är PNG i ursprunglig upplösning. Desktopbilderna är 2880 × 1800. Androidbilderna kommer från respektive testvy.
