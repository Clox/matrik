# Granskning av Matrik-loggorna

Den 17 december 2026 utgick arbetet från `16480478a9d98a7e50684a724130e1768aa92bb3`. Den hämtade utvecklingsgrenen och produktionsarbetskopian i `/home/oscar/projects/matrik-production` hade samma revision. Ändringen gjordes i en separat arbetskopia på `codex/matrik-logo-spacing`.

## Jämförelse

- [Båda färgvarianterna före och efter](logotyper-fore-efter.png) visas på inloggningssidans och sidomenyns bakgrunder.
- [Detaljer före och efter](detaljer-fore-efter.png) visar vänsterkanten av a:et mot tallriken och mellanrummet mellan i och k. Förstoringen av a:et gör det möjligt att se den tunna kanten.
- [Inloggning på dator](inloggning-desktop.png), [sidomeny på dator](sidomeny-desktop.png) och [inloggning på Android](inloggning-android.png) visar appen i Chrome. Skärmbilderna är sparade i PNG. Datorbilderna visar utsnitt med dubbel pixeltäthet.

## Kontroll

Det tidigare skriptet började färga om bokstäver vid x = 700. Vänsterkanten av a:et går några pixlar längre åt vänster. Generatorn använder nu hela a:ets gröna färgyta och behåller den befintliga genomskinligheten längs kanten. Båda varianterna byggs från [samma oförändrade original](../../assets/branding/matrik-logo-source.png) med `node scripts/generate-matrik-symbol.js`. Två körningar gav identiska kontrollsummor för de nya filerna.

Bilderna är 2138 × 735 pixlar med samma alfakanal i båda varianterna. En jämförelse mot revisionen ovan visade att gaffel-k:et har flyttats exakt 24 pixlar utan omskalning. Utöver flytten ändrades enbart färgen i 370 pixlar i det ljusa a:et. Tallriken, M:et, de övriga bokstäverna och den guldfärgade kniven är oförändrade. Även ikonerna är oförändrade.

Den isolerade DEV-profilen `matrik-logo-spacing` använde http://127.0.0.1:31108/ med API på port 31107, egen PostgreSQL på 31106, syntetiskt testkonto och tom testkatalog. Frontend och `/api/status` svarade. Webbläsarnas SHA-256 för visade bilder matchade arbetskopian. På datorn var loggorna 410 respektive 162 CSS-pixlar breda. På den fysiska Android-enheten var inloggningsloggan 310 CSS-pixlar bred. Den inloggade mobilvyn använder som tidigare enbart tallrikssymbolen.

Alla 12 riktade tester för logotyper, start, navigering och DEV-resurser gick igenom. Ingen driftsättning gjordes.
