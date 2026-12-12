# DEV på dator och telefon

Ja, `https://lenovard.tailc13527.ts.net:8444/` är rätt privata DEV-adress. Telefonen är nu på DEV:s inloggningssida och utloggad. Tailscale ger nätverksåtkomst; det loggar inte in dig i Matrik.

## Logga in

Öppna samma HTTPS-adress på datorn och använd DEV:s syntetiska administratörskonto:

- E-post: `admin@matrik.test`
- Lösenord: läs lokalt på serverdatorn från `~/.matrik-development/test-accounts.json` (filen har rättighet `0600`). Kör `cat ~/.matrik-development/test-accounts.json` i en terminal och använd lösenordet bredvid `admin@matrik.test`.

Samma DEV-konto fungerar i telefonens och datorns webbläsare. PROD-kontot används inte här. Du behöver inte registrera en ny användare.

## Installera på telefonen

Chrome visar installationsdialogen **Matrik DEV**, men efter att den godkänts öppnas appen inte automatiskt. Vid kontrollen hittades ingen separat DEV-ikon efter omladdning; Chrome rapporterade heller ingen installerad DEV-app. Installationen är därför inte verifierad än. Det fungerar att fortsätta testa i Chrome via HTTPS-adressen.

Den befintliga hemskärmsikonen **Matrik** öppnar PROD. Använd inte den för DEV-test. Om du vill försöka installera igen: uppdatera Chrome från Play Butik, öppna DEV-adressen på nytt, välj **Installera Matrik DEV**, bekräfta **Installera** i Chromes dialog och leta efter **Matrik DEV** i applistan. Telefonen kör Chrome `143.0.7499.146`; Googles Android-stable var `159.0.8154.58` den 8 december 2026. Det kan bidra till problemet, men är inte bevisat som orsak ([Chrome 159 för Android](https://chromereleases.googleblog.com/2026/12/chrome-for-android-update_01806572868.html), [Chromes PWA-installationsguide](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app)).

Jag korrigerade DEV:s installationskontroll så att den använder DEV-manifestet i stället för PROD:s manifestadress, och förtydligade vad som händer efter att installationsrutan stängs. Riktade tester: 6 godkända. `npm run build` lyckades med projektets befintliga varning om ett JS-paket på cirka 959 kB. PWA-ikonen behöver fortfarande bekräftas efter en Chrome-uppdatering.

Rättelsen är committad och pushad som `c161020` till `origin/codex/matrik-backup-infrastructure`. DEV-tjänsten startades om och kör den nya revisionen. Produktionen är fortsatt på revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139` med 0 ändrade filer i produktionskatalogen. Ingen PROD-data ändrades.

## Granskningsunderlag

- [Fullständig verifiering](/home/oscar/projects/matrika/docs/granskning-dev-workflow-2026-12-12/VERIFIERING.md)
- [Skärmbild från DEV på Android](/home/oscar/projects/matrika/docs/granskning-dev-workflow-2026-12-12/android-dev-login.png)
- [Granskningsmappen](/home/oscar/projects/matrika/docs/granskning-dev-workflow-2026-12-12/)
