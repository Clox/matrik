# Inloggning: verifiering på Android 2026-12-05

## Orsak och ändring

Den installerade PWA:n öppnade `/auth/login`, men dess Service Worker svarade med det cachade appskalet för navigeringen. När servern nåddes använde den gamla OAuth-flödet alltid `http://127.0.0.1:4173/auth/callback`, som på Android avser telefonen. Servern använde dessutom en gemensam Google-token som både användarinloggning och behörighet till receptdata. Utloggning från telefonen raderade token för alla enheter.

Service Worker lämnar nu `/auth/*` till servern. Servern väljer callback-adress utifrån godkänd lokal adress eller `MATRIK_HTTPS_ORIGIN`, kontrollerar OAuth-state och verifierar Googles ID-token. Google-kontot kontrolleras mot receptarket före inloggning. Webbläsare får varsin persistent HTTP-only-session; API:er kräver denna session och en matchande server-token. Utloggning avslutar den aktuella sessionen och rensar den enhetens skyddade offlinecache efter kontroll av väntande operationer.

## Genomförda tester

- ADB: `234274f9` (OPPO CPH2449) var ansluten och auktoriserad. Chrome DevTools anslöt till den installerade Matrik-PWA:n via ADB-forward.
- Den nya inloggningssidan granskades på telefonen. En stor logotyp, texten ”Familjens måltidsplanering”, ”Välkommen” och en central Google-knapp visas. Den gamla tekniska texten, dubbla logotypen och lilla länken är borta. Skärmbild: `.local/matrik-auth-login-android.png`.
- Tryck på inloggningsknappen på telefonen öppnade Googles riktiga inloggningsvy. Service Worker stoppade inte längre navigeringen. Google visade `redirect_uri_mismatch` eftersom den nya HTTPS-callbacken ännu inte var registrerad i OAuth-klienten. Skärmbild: `.local/matrik-auth-redirect-android.png`.
- Efter Androids bakåtknapp visade Matrik ”Inloggningen slutfördes inte. Försök igen.”
- Serverns `/auth/login` gav HTTP 302 med korrekt HTTPS-callback. Simulerat avbruten och utgången OAuth-state gav återkomst till inloggningssidan med begripligt fel. Felmeddelandet för avbruten inloggning kontrollerades även i PWA:n på telefonen. Skärmbild: `.local/matrik-auth-error-android.png`.
- Utan inloggningssession svarade `/api/meal-plan` HTTP 401. Sessionens skapande, beständiga filrättigheter och utloggning kontrollerades automatiskt med separata testdata.
- Den utloggade PWA:n stängdes helt och öppnades med både Wi-Fi och mobildata avstängda. Bara inloggningssidan visades. IndexedDB innehöll enbart `/api/status`, och Cache Storage saknade recept, plan och bilder. Skärmbild: `.local/matrik-auth-offline-logged-out-android.png`. Båda nätverksanslutningarna aktiverades igen och serverkontakt verifierades.
- `npm test`: 115 av 115 passerade. `npm run build`: produktionsbygget passerade. Den lokala systemd-tjänsten startades om och den installerade PWA:n tog emot det nya appskalet.
- Serverns måltidsplan var fortfarande revision 244 med 11 planerade poster. Inga måltider, inventeringar eller inköp skrevs under dessa tester.

## Återstående praktisk verifiering

Google Cloud-klienten måste lägga till `https://lenovard.tailc13527.ts.net:8443/auth/callback` som auktoriserad redirect URI, med `http://127.0.0.1:4173/auth/callback` kvar. Innan dess kan Google inte lämna tillbaka en autentiseringskod. Efter ändringen behöver användaren genomföra Googles kontoval och samtycke på telefonen. Då ska återinloggning, PWA-omstart, bibehållen session, offline-start för inloggad användare och utloggning efter inloggning testas på den fysiska enheten. De momenten är ännu inte verifierade och ska inte beskrivas som passerade.

Serverns planeringsfil är gemensam för Google-konton med åtkomst till samma receptark. Inloggning från ett annat konto byter serverns Google-token och upphör därmed tidigare kontots aktiva sessioner när de återansluter. Väntande lokala ändringar spärras från att användas med ett nytt konto och bevaras tills det tidigare kontot loggar in och synkroniserar dem.
