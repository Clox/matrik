# Demobilder för Om Matrik

Bilderna visar riktiga appvyer med det syntetiska DEV-hushållet Familjen Andersson. Kalender och inköpslista använder samma sjudagarsperiod. Inventering och inköp är två steg i samma plan. Svenska och spanska fångas separat.

## Återskapa

Starta den isolerade profilen enligt [utvecklingsmiljön](./utvecklingsmiljo.md). Kontrollera `npm run dev:status`. Kommandot nedan kräver profilens privata `MATRIK_DEV_HOME` och skriver om enbart Familjen Anderssons syntetiska plan.

```bash
MATRIK_DEV_HOME=ABSOLUT_SÖKVÄG_TILL_DEV_PROFIL npm run dev:demo
node scripts/capture-demo-screenshots.js --url http://127.0.0.1:27146 --language sv --out .local/demo-sv
node scripts/capture-demo-screenshots.js --url http://127.0.0.1:27146 --language es --out .local/demo-es
node scripts/prepare-demo-web.js
```

Använd profilens faktiska webbport. Chrome måste vara installerad eller anges med `CHROME_BIN`. Fångsten använder endast loopback och DEV:s syntetiska medlemskonto. Kontots språk återställs efter fångsten. Om processen avbryts kan språket behöva återställas i testkontot.

Fångstskriptet använder riktiga UI-vyer och ersätter receptfotografier enbart i fångstwebbläsaren med bilder ur `scripts/demo-assets/maltider-ai.webp`. Bildarket är AI-genererat för denna presentation. Originalfotografier, kortbilder och tryckoriginal ändras inte. `prepare-demo-web.js` beskär kalendern och optimerar webbversionerna till WebP. Inventeringsbilderna sparas i respektive `.local/demo-*/inventering.png` och `inventering-mobil.png`. Webbversionerna beskärs för desktop och mobil.

Vid gränssnittsändringar, kontrollera fångsternas språk, period, läsbarhet och beskärning i båda storlekarna innan de nya webbversionerna committas. Kontrollera även receptstatus och rättigheter på nytt. Använd aldrig privata hushåll i publicerade demobilder.
