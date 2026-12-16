# Bildrättigheter och proveniens

Inventeringen gäller den isolerade DEV-katalogens bildreferenser vid granskningen 2026-12-16. [BILDINVENTERING.csv](BILDINVENTERING.csv) innehåller samtliga 294 referenser, 218 unika filhashar och markeringar för de tre valda webbkortens bilder. Hasharna har kontrollerats mot filernas byte. Detta styrker filidentitet, inte upphov eller nyttjanderätt. Flera referenser kan avse samma fil. Statuskolumnen kommer från DEV-profilens sparade katalog före tidigare demoförberedelser och är ingen ny kontroll av produktionen.

## De tre valda webbkorten

Samtliga tre valda matbilder saknar styrkt upphov och nyttjanderätt i det granskade underlaget. De genererade kortfronterna nedan är renderade kortfiler. Korten är i DEV-urvalet. M005 var ett utkast före tidigare DEV-demoförberedelser. Ingen status eller något urval har ändrats i denna uppgift.

| Kort | Vald bildvariant | Webbfrontens filnamn |
|---|---|---|
| M005 Hemmagjorda köttbullar | `zoomout-20261119` | `0a100342a431d66149aecf82fa178f1495cd2d9c4f1787c777b1b30c63ca2eb8.webp` |
| M007 Tacos | `zoomout-20261119` | `24b4ac1b735514587ba8f1097eab14c243728613cf0c6d622184e6ff7aca70e4.webp` |
| M039 Kåldolmar | `m039-kaldolmar-approved-20261122` | `22e3dadf6e1fa7b0cce243182244602037a4452eac65f2f7e10a2fcff9c867dd.webp` |

M005 och M007 har beskrivningen ”Alternativ bild - utzoomad komposition”. M039 är märkt ”originalfoto” i katalogen. Dessa etiketter och variantnamn visar hur materialet registrerats. De bevisar varken fotografens identitet, att bilden är ett foto eller att användningen är tillåten. De tre valda filerna saknade läsbara EXIF-fält för Artist och Copyright vid kontrollen. För bildkällornas fullständiga SHA-256, se raderna `M005:base`, `M007:base` och `M039:base` i CSV-filen. Kortens baksidor består av renderad text och symboler, utan matfoto.

## Övriga bilder och recepttexter

- **AI-genererat demomaterial:** Matbildarket `scripts/demo-assets/maltider-ai.webp` skapades för demot och används i skärmbilderna av riktiga appvyer. Det ersätter inte originalen i katalogen eller på korten. Kontrollera genereringens underlag, tjänstens villkor och eventuella inmatade referensbilder om materialet ska användas externt. Ingredienssymbolerna är Twemoji med CC BY 4.0 och befintlig attribution.
- **Katalogens original och alternativ:** Bildreferenserna finns i CSV-filen med recept-ID, variant och filhash. Lagring i Google Drive eller benämningen originalfoto visar inte vem som skapat bilden. För andra bilder än demot är eventuell AI-generering också obekräftad. Google-kontrollen i föregående granskning stoppades av utgånget eller återkallat token. För varje bild behöver ursprungsfil och eventuell metadata matchas mot Drive-raden i Rätt-bilder, originalets källa, upphovsperson och skriftligt tillstånd eller licens för webb, tryck och bearbetning. Om bilden är AI-genererad behövs i stället genereringshistorik, verktyg och villkor samt underlag för eventuella referensbilder.
- **Recepttexter:** Recept och korttexter är separata från bildrättigheterna. Kontrollera textens källa, författare och tillstånd för publicering och bearbetning mot redaktionellt underlag och tidigare versioner. Aktiv status visar publiceringsläge och styrker inte upphov. Inga recepttexter eller publiceringsstatusar ändrades.

## Återskapa inventeringen

Kör med den privata DEV-profilens katalog och dess sparade statusunderlag. Skriptet exporterar inga bildfiler eller recepttexter. Om underlaget ändras beskriver resultatet den nya ögonblicksbilden.

```bash
PROFILE="$HOME/.matrik-development-worktrees/about-privacy"
python3 scripts/audit-card-image-sources.py \
  --published-dir "$PROFILE/published" \
  --baseline-catalog "$PROFILE/catalog-before-demo-card-status.json" \
  --selection-file "$PROFILE/public-card-selection.json" \
  --output .local/bildinventering.csv
```
