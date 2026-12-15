# Resultat: vit porslinstallrik i Matrik-logotypen

Tallriken är nu ogenomskinlig där den är som ljusast: RGB 255, 255, 255. Brättets neutrala skuggning och den diskreta yttre skuggan finns kvar; bakgrunden runt logotypen är transparent. Övrig logotyp, favicon och appikoner är oförändrade.

Jag kontrollerade alla 67 833 pixlar innanför tallrikens kant och lade till ett regressionstest. Korrigeringen ingår i PROD-revision `4375973a8d2fc3a3a6c5c7306bd08dd3fc94bbad`. Fullständiga release-, backup- och tidsuppgifter finns i [granskningsrapporten för inloggningen](../granskning-inloggning-kompakt-2026-12-15/SVAR.md).

![Korrigerad logotyp mot röd testbakgrund](./rod.png)

[Ordinarie bakgrund](./ljus.png) · [Mobil](./mobil.png) · [Dator](./dator.png)
