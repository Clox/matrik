# Resultat

Dialogen **Kontouppgifter** under **Personer i hushållet** är justerad och verifierad i DEV. UI-ändringen committades som `5e1e6ca` och pushades till `codex/matrik-shopping-hierarchy`. DEV-tjänsten startades om och rapporterar nu samma aktiva apprevision. Ingen PROD-driftsättning gjordes; ändringen följer med nästa ordinarie release.

- Dialogen visar endast knappen **Stäng**. Den gemensamma dialogkomponenten behåller avbrytknappen som standard för andra dialoger.
- Fälten använder rubrik ovanför värdet: mindre, diskret rubrik och tydligt värde. Värden kan radbrytas på smala skärmar.
- **Stäng** stänger dialogen och återgår till hushållsvyn.

## Verifiering

- Visuell granskning i DEV på desktop och mobil viewport med syntetiskt testkonto.
- Tillgänglighetsträdet visar rubrik/värde-par och endast en knapp, **Stäng**.
- `npm run build` passerade. DEV-webb och API svarade HTTP 200.
- Full testsvit kördes inte för denna avgränsade UI-justering. Vite rapporterade den befintliga varningen om ett stort huvud-JavaScript-paket.

Bilderna är PNG och visar hela dialogen i båda vyerna. De använder enbart testdata. De 20 tidigare ocommittade filerna i arbetskopian bevarades och ingick inte i ändringen.
