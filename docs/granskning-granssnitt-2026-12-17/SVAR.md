# Matrik i DEV

Gränssnittet är uppdaterat och tillgängligt i [DEV](https://lenovard.tailc13527.ts.net:8444/). PROD är oförändrad.

- Planeringskalendern placerar datum efter veckodag vid sju kolumner. Inventeringen visar måltidstyp och status.
- Receptbiblioteket har kortvy och listvy, större bilder och bevarad sökning och navigering.
- Receptspråk och visningsläge sparas per konto. Snabbväxling mellan svenska och spanska bevarar recepttillståndet.
- DEV-markeringen ligger över layouten utan reserverat utrymme.

## Verifiering

280 Linux/PostgreSQL-tester, 27 backuptester, policykontroll och bygge godkändes. Chrome testades på desktop, surfplatta och mobilstorlekar. Fysisk Android testades inte. Vite varnar för huvudpaketets storlek.

Kodändringarna finns i commit `fecd780` på `codex/matrik-interface-2026-12-17` och är integrerade i den lokala kanoniska DEV-grenen `codex/matrik-development`. Tidigare DEV-revision var `f19a871`. Migrering `007_recipe_preferences.sql` lägger till kontobundna inställningar. Ingen produktionssättning eller produktionsrollback utfördes.

## Förstudie

[Förstudien](FORSTUDIE-MANGDER.md) och [registergranskningen](REGISTERGRANSKNING.md) omfattar 190 ingrediensposter och 76 recept. Mängdlogik och receptdata är oförändrade. Quire krävde inloggning. Beslut behövs om avrundningsprofiler, lager och historik, uppskattade omräkningar och förpackningskostnad innan nästa etapp.

[Skärmbilder och verifiering](VERIFIERING.md)
