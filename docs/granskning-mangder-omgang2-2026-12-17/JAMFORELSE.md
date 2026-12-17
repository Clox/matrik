# Katalogjämförelse

[JAMFORELSE.csv.gz](JAMFORELSE.csv.gz) innehåller 13 065 beräkningar för 1–12, 24, 50 och 100 portioner, inklusive strukturerade alternativ. Mängder anges i radens ursprungliga enhet. Visningsfältet använder köksmått.

Referensen före mängdmotorn kommer från beräkningsreglerna i `e0a094b`. Föregående motor kommer från `00665e9`. Absoluta och relativa avvikelser redovisas mot båda. Tom relativ avvikelse betyder att referensvärdet var noll. Varning vid över 30 % avvikelse från exakt mängd.

22 rader skiljer sig mer än 25 % från föregående motor och mer än 0,01 enhet. De flesta gäller vitlök vid en portion, där en halv klyfta ersätter en hel. Två varningar gäller hela lagerblad vid 3 portioner.

| Recept | Ingrediens | Portioner | Föregående | Ny | Visning |
|---|---|---:|---:|---:|---|
| M001 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M012 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M014 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M015 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M020 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M024 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M025 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M026 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M029 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M030 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M031 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M033 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M034 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M036 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M037 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M042 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M043 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M044 | Lagerblad | 1 | 1 st | 0.5 st | ½ st |
| M045 | Vitlök | 1 | 1 klyftor | 0.5 klyftor | ½ klyftor |
| M049 | Grönsaksbuljongtärningar | 1 | 1 st | 0.5 st | ½ st |
| M051 | Lagerblad | 1 | 1 st | 0.5 st | ½ st |
| M059 | Majskolvar | 1 | 1 st | 0.5 st | ½ st |

Återskapa med `node scripts/audit-quantity-round2.js ABSOLUT_KATALOGFIL ABSOLUT_RAPPORTMAPP`. Katalogfilen måste vara den publicerade lokala utvecklingskatalogen. Skriptet hämtar referenskod ur Git-historiken.
