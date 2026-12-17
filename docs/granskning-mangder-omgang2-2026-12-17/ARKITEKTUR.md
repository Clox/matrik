# Mängdmodell

## Beräkningskedja

1. Originalmängd och portionsantal läses från receptet. Decimaler skalas med rationell aritmetik. Fasta mängder bevaras.
2. Ingrediensprofil och eventuellt receptundantag väljer praktisk avrundning. Originalmängden bevaras vid grundportioner. Avrundning sker från originalet vid varje ändring.
3. Instruktioner använder samma praktiska total. Andelar avrundas inom totalen och rester beräknas genom subtraktion. Fasta mängder per enhet och proportionella hjälpmängder har separata lägen.
4. Planeringen normaliserar kompatibla enheter och summerar per ingrediens-ID. Godkända uppskattningar markeras. Inkompatibla familjer hålls isär.
5. Lager och tidigare täckning dras av före inköpsavrundning. Förpackning räknas bara när storleken är känd. Historiska kvitton bevaras.
6. Presentationen väljer köksmått och språk utan att ändra underliggande värde.

## Standardprofiler

| Profil | Bas | Steg | Riktning | Minsta steggräns | Inköpssteg |
|---|---|---:|---|---:|---:|
| exact | Alla | 0 | nearest | 0 | 0 |
| half | st | 0.5 | nearest | 0.5 | 1 |
| quarter | st | 0.25 | nearest | 0.25 | 1 |
| whole | st | 1 | nearest | 1 | 1 |
| egg | st | 0.5 | nearest | 0.5 | 1 |
| weight | g | 5 | nearest | 1 | 0 |
| liquid | ml | 5 | nearest | 1 | 0 |
| oil | ml | 25 | nearest | 1 | 0 |
| spice | ml | 1.25 | nearest | 0 | 0 |
| precision | Alla | 0 | nearest | 0 | 0 |
| clove | klyftor | 0.5 | nearest | 0.25 | 1 |
| slice_whole | skivor | 1 | nearest | 1 | 1 |
| slice | skivor | 0.5 | nearest | 0.5 | 1 |

## Mängdberoende intervall

Gränsen gäller mängd i profilens basenhet. Avvikelsen är relativ till exakt mängd. Om kandidaten ligger utanför toleransen behålls exakt mängd. Positiva mängder får inte avrundas till noll.

| Profil | Under | Steg | Högsta avvikelse |
|---|---:|---:|---:|
| whole | Ingen gräns | 1 | 35 % |
| half | 0.75 | 0.25 | 20 % |
| half | Ingen gräns | 0.5 | 25 % |
| quarter | 1 | 0.25 | 20 % |
| quarter | Ingen gräns | 0.25 | 15 % |
| egg | 1.5 | 0.5 | 20 % |
| egg | Ingen gräns | 1 | 25 % |
| weight | 20 | 1 | 8 % |
| weight | 1000 | 5 | 4 % |
| weight | 2000 | 50 | 4 % |
| weight | Ingen gräns | 100 | 4 % |
| liquid | 5 | 0.5 | 8 % |
| liquid | 30 | 2.5 | 8 % |
| liquid | 100 | 5 | 6 % |
| liquid | 500 | 10 | 4 % |
| liquid | Ingen gräns | 50 | 4 % |
| oil | 5 | 0.5 | 8 % |
| oil | 15 | 1.25 | 10 % |
| oil | 100 | 5 | 8 % |
| oil | 250 | 25 | 8 % |
| oil | Ingen gräns | 50 | 8 % |
| spice | 1 | 0.25 | 10 % |
| spice | 5 | 1 | 12 % |
| spice | 15 | 2.5 | 15 % |
| spice | 60 | 5 | 12 % |
| spice | Ingen gräns | 15 | 12 % |

## Enheter och undantag

Vikt, volym, antal, klyftor, skivor och förpackningar är separata familjer. Smör har en uppskattad omräkning på 95 g per dl fast smör enligt [Arla](https://www.arla.se/artiklar/smor-innehall-anvandning/). Den används vid summering och prissättning och märks som uppskattad. Övriga familjebyten kräver dokumenterad och godkänd faktor. Produktförpackningar kräver uppgiven storlek.

Registerprofiler och enhetsundantag finns i [REGISTER.md](REGISTER.md). Dessertrecept använder precisionsprofil för bland annat mjöl, socker, ägg och gelatin. En hel lök kan delas, medan hela lagerblad ibland ger större relativ avvikelse vid små mängder.

## Versioner och återställning

Konfiguration version 2 lagrar intervall, registerprofiler och textbundna referenser. Version 1 uppgraderas vid läsning med bevarade administratörsändringar. Sparade versioner kan läsas in som utkast och sparas som en ny revision. Äldre rader skrivs inte om. Ändrad källtext ogiltigförklarar motsvarande referenser tills de granskats. Databasens befintliga recept, planer och historik migreras inte destruktivt.

Kod finns i `shared/quantity-engine.js`, `shared/instruction-quantities.js`, `shared/shopping-list.js`, `shared/pricing.js`, `shared/quantity-config-upgrade.js` och `src/QuantityAdmin.jsx`.
