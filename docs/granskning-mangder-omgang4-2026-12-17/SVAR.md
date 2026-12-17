# Omgång 4: permanent kvalitetsstandard

Standarden finns i [recept- och mängdstandarden](../recept-och-mangdstandard.md). AGENTS.md hänvisar till den. Gemensam kvalitetskontroll används i receptredigeringen och vid API-sparande. Kör `npm run quality:check -- KATALOGJSON` för katalogkontroll.

Strukturella fel stoppar sparande. Redaktionella varningar kräver granskning; dokumenterade undantag ändrar varningens status. Kontroll av fri text och råvarors faktiska egenskaper kräver redaktionell bedömning.

Nya riktade regressioner kördes med `node test/recipe-quality.test.js`. PROD har inte ändrats. Produktionsrevision och GitHub kunde inte verifieras från den isolerade miljön.
