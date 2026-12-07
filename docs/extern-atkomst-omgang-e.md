# Matrik E: extern åtkomst via matrik.se

Status 2026-12-07: kod och isolerade tester är klara. Publik DNS, tunnel och Google Cloud är **inte** ändrade. Privat Tailscale-adress och produktionstjänst fungerar som tidigare. Aktivera inte publik DNS förrän stegen nedan är klara och de gamla enheternas offlineköer är tomma.

## Domän och DNS före ändring

`matrik.se` använder `docks14.rzone.de` och `shades05.rzone.de` som auktoritativa namnservrar (STRATO DNS; registratorn är inte verifierad). Observerade poster: apex A `217.160.0.186`, AAAA `2001:8d8:100f:f000::200`, MX `5 smtp.rzone.de`, `www` CNAME till `matrik.se`, `_dmarc` TXT `v=DMARC1;p=reject;`. Apex svarar med en Apache-sida på HTTP; HTTPS ger TLS-fel. Detta är ett punktprov, **inte** en fullständig zonexport. Exportera och jämför därför alla befintliga poster, även e-post-, verifierings- och eventuella subdomänposter, innan namnservrar byts.

Cloudflares kostnadsfria plan kräver att domänen läggs till som **full DNS-zone** och får Cloudflares namnservrar. Delvis CNAME-anslutning med kvarvarande externa namnservrar kräver Business/Enterprise och ska inte beställas för detta projekt. Behåll domänregistreringen där den är; byt endast namnservrar efter att alla poster importerats och granskats. Ingen betaltjänst behövs för den planerade lösningen.

## Cloudflare och tunnel

`cloudflared` 2026.12.0 är installerad i `/home/oscar/.local/bin/cloudflared`. Programmet har ännu ingen tunnelidentitet eller tjänst. Nästa steg kräver tillgång till Cloudflare-kontot och namnserverinställningen hos domänens registrator:

1. Lägg till `matrik.se` i Cloudflare på Free-planen. Granska den importerade DNS-zonen mot en fullständig export från nuvarande DNS. Bevara särskilt MX, DMARC, SPF/DKIM om de finns, verifieringsposter och andra värdnamn. De nuvarande A/AAAA-posterna för apex och `www` ska ersättas av tunnelns post först vid publicering.
2. Ändra namnservrar hos registratorn till **de två exakta adresser som Cloudflare tilldelar zonen**. Vänta tills zonen visas som aktiv och kontrollera att e-post och övriga DNS-funktioner fortfarande fungerar. Ange inga påhittade namnserveradresser.
3. Logga in med `/home/oscar/.local/bin/cloudflared tunnel login`, välj `matrik.se` och skapa en permanent namngiven tunnel, till exempel `matrik-family`, med `cloudflared tunnel create matrik-family`. Lägg inte `cert.pem` eller tunnelns UUID-json i Git. Förvara dem i `~/.cloudflared` med begränsade rättigheter.
4. Kör `./scripts/install-cloudflare-tunnel.sh TUNNEL_UUID` i projektet. Skriptet skapar en lokal konfiguration som **enbart** skickar `matrik.se` till `http://127.0.0.1:4173` och svarar 404 för andra värdnamn. Det förbereder `matrik-cloudflared.service` men startar den inte. Kontrollera `cloudflared --config ~/.cloudflared/matrik.yml tunnel ingress validate`.
5. När appen, Google OAuth och offlineköerna är kontrollerade: kör `cloudflared tunnel route dns matrik-family matrik.se`, granska att apex blir en proxad CNAME till tunnelns `*.cfargotunnel.com`, och aktivera `systemctl --user enable --now matrik-cloudflared.service`. Använd inte Quick Tunnel eller routerportöppning. `loginctl show-user "$USER" -p Linger` ska vara `Linger=yes` så användartjänster startar efter omboot.
6. Lägg till en Cloudflare Cache Rule för värdnamnet `matrik.se` som **bypass cache** för `/api/*` och `/auth/*`; aktivera inga regler som tvingar Edge Cache TTL på dessa sökvägar. Appen skickar även `Cache-Control: no-store` på dessa svar, inklusive privata bilder. Kontrollera anonymt och inloggat svar med `curl -I`, där privat svar ska sakna `HIT` och ha `no-store`.

Stoppa extern åtkomst snabbt med `systemctl --user stop matrik-cloudflared.service` och vid behov `systemctl --user disable matrik-cloudflared.service`. Detta stoppar bara tunneln; databasen, Matrik på loopback och Tailscale påverkas inte. Ta bort Cloudflares publika DNS-route om ett längre stopp behövs. Extern åtkomst är beroende av att Linux Mint-datorn och dess internetanslutning är igång.

## Google OAuth

Implementationen använder `/auth/callback`; lägg till **`https://matrik.se/auth/callback`** som Authorized redirect URI på den befintliga Web application-klienten. Behåll `https://lenovard.tailc13527.ts.net:8443/auth/callback` och lokal loopback-URI. Servern skickar Google-anropet, så en Authorized JavaScript origin behövs inte för Matrik-koden; om Google Cloud begär en sådan för klientens övriga användning kan `https://matrik.se` läggas till utan sökväg. Kontrollera OAuth-consentens authorized domain och om projektet ännu körs i Testing: varje ny familjemedlem kan då också behöva läggas till som test user. Gör ingen ändring av redaktionella Sheets/Drive-scopes eller token.

Google `sub` är kontots stabila nyckel. Domänbytet ändrar därför inte konto eller hushåll. OAuth state är knutet till webbläsaren med en kortlivad HttpOnly/SameSite-cookie; callback måste komma på samma origin som login startade från. Både privata adressen och matrik.se tillåts explicit, medan proxyheaders inte får bestämma callback-adress.

## Begränsad familjeåtkomst

Familjeläget är standard: alla konton nekas om de inte finns i den privata åtkomstfilen `.local/family-access.txt`. Före kodbyte i produktion: kör `node --env-file=.local/prod-runtime.env scripts/family-access.js seed-existing 2` **från produktionskatalogen efter att den nya skriptfilen har installerats**. Kommandot kräver exakt två registrerade konton och lägger till deras stabila Google-ID utan att ändra konton eller hushåll. Gör en verifierad backup både före och efter utrullningen; den nya backupkoden tar med åtkomstfilen och avvisar en backup om den saknas.

Godkänn en ny familjemedlem med `node scripts/family-access.js add person@example.com` i produktionskatalogen. Om `.env` inte har produktionssökvägen, använd `node --env-file=.local/prod-runtime.env scripts/family-access.js add person@example.com`. E-postadressen måste vara verifierad hos Google. Kontot skapas först vid personens egen inloggning och får inget hushåll förrän en giltig kod accepteras. `remove` återkallar åtkomst även för en befintlig session vid nästa API-anrop; `list` visar godkända e-postadresser men maskerar äldre Google-ID. Denna serverfil är oberoende av inbjudningskoderna, som fortsatt inte binds till e-post. En framtida lansering kan avlägsna spärren genom `MATRIK_FAMILY_ACCESS_MODE=open` efter separat säkerhetsbeslut.

## Säkerhetskontroller och tester

- PostgreSQL är bunden till `127.0.0.1:55433`; Matrik till `127.0.0.1:4173`. Tunneln har en enda ingress till webbappen, plus 404-fallback. Ingen SSH-, databas- eller annan lokal tjänst routas.
- Sessioner är slumpmässiga och serverlagrade; cookie är HttpOnly, SameSite=Lax och Secure på HTTPS. CSRF kräver sessionsbundet header-värde för skrivningar. OAuth state är engångsbruk och knutet till samma webbläsare. Origin och Host valideras exakt. Ingen generell CORS-konfiguration finns. Inloggningsstarter begränsas till 15 per klientadress och 15 minuter; inbjudningskoder har sedan tidigare 10 försök per konto/IP och 15 minuter.
- Hushållsmedlemskap och ägarroller kontrolleras i PostgreSQL för läsning och skrivning. Global redaktionell administration kräver separat `system_admin`. Inga produktionsdata används i automatiska testskrivningar. Fel på servern ges generiskt till klienten, och privata API-/auth-svar skickas med `no-store`.
- De fyra överhoppade D-testerna hade villkoret `MATRIK_DATABASE_URL` **och** `MATRIK_INVITE_SECRET`. De kördes i en ny `matrik_e_test`-databas i den befintliga testcontainern. Hela sviten: 138 godkända, 0 misslyckade, 0 överhoppade. Detta inkluderar de fyra testerna för hushållsisolering, samtidiga inbjudningar och kodförsök. `npm run build` och `git diff --check` lyckades. En separat HTTP-kontroll gav `no-store` på status och nekade API-svar samt 403 för fel Host.

## Byte av PWA-origin

Lämna gamla PWA:n och dess lagring kvar. På **både Linux Mint och OnePlus**: öppna gamla privata adressen med nät, vänta tills synkroniseringsindikatorn är klar och kontrollera att inga väntande ändringar visas. Den lokala kön finns inte på servern och måste kontrolleras på varje enhet direkt före DNS-övergången. Gör inga skrivningar under den sista kontrollen.

På OnePlus Nord 3: öppna `https://matrik.se/` i Chrome med Tailscale avstängt, logga in med **samma Google-konto**, bekräfta att rätt hushåll, kalender, inköp, recept och bilder har hämtats. Låt appen ladda färdigt online. Välj sedan Chromes **Installera app/Lägg till på startskärmen**, öppna den nya ikonen och kontrollera att adressfält saknas. Prova navigering, QR-kamera, delning/kopiering och inbjudan i en kontrollerad testomgång. Koppla därefter tillfälligt bort både Wi-Fi och mobildata, öppna plan, inköp och recept, gör endast en ofarlig ändring i ett testhushåll, återanslut och kontrollera att den synkas en gång. Radera inte den gamla appen förrän allt fungerar och köerna är tomma.

På iPhone/iPad, om en fysisk enhet finns: öppna domänen i Safari, logga in, kontrollera hushåll och inbjudan, välj **Dela → Lägg till på hemskärmen**, öppna ikonen och prova samma navigerings-, kamera-, delnings- och offlineflöde. Fysisk iOS-verifiering är ännu **inte genomförd**. Simulerad mobilbredd eller Android-prov räknas inte som iOS-prov.

## Drift och återställning

`matrik.service` startar automatiskt och har `Restart=on-failure`; PostgreSQL-containern har `restart: unless-stopped`; daglig operativ och veckovis redaktionell backup ligger kvar på aktiva användartimrar. Ett färskt operativt backup-prov före E-ändringar: `/home/oscar/.local/share/matrik-production-backups/2026-12-07T14-52-20-880Z/`, verifierat genom återställning till separat databas. Efter utrullning: kör ny daglig backup och verifiera att `.local/family-access.txt` finns i arkivet. Den äldre backupen är rollbackpunkt för kod, inte en instruktion att skriva över nyare familjedata.

Produktionskoden ska först rullas ut efter isolerade tester, sedan granskas på privata adressen, och först därefter får Cloudflare-routen aktiveras. Om problem uppstår efter publicering: stoppa tunneltjänsten och behåll produktionsdatabasen orörd medan felet undersöks.
