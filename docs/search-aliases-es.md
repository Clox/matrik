# Spanska söksynonymer

De lokala sökorden ligger i `data/i18n/search-aliases-es.json`. `ingredients` använder befintligt ingrediens-ID och `recipes` befintligt recept-ID. Varje post är en lista med alternativa sökord. Visningsnamn ligger kvar i `ingredients-es.json` respektive `recipe-titles-es.json`.

Lägg bara till ord som verkligen kan beteckna samma ingrediens eller rätt. Ett brett ord kan ge flera relevanta resultat, men får aldrig slå samman ingrediens-ID:n. Särskilda potatissorter, purépulver, köttdetaljer och regionala produkter ska fortsatt ha egna ID:n. Kontrollera svensk originalbenämning och aktuell receptanvändning innan en synonym läggs till. Använd helst en kvalificerad fras när ett regionalt ord kan betyda olika råvaror, till exempel `frijoles rojos` i stället för en generell mappning av `frijoles`.

`src/catalog-search.js` är den gemensamma sökningen. Den söker samtidigt i svenska originalnamn, spanska visningsnamn, ID:n och synonymer. Accenttecken som á och a jämförs lika, medan ñ förblir skilt från n. Singularformer hittas oftast som delsträngar av pluralformer; skriv ut båda i registret när stavningen skiftar. Direkta träffar på receptnamn, kortnummer och ID prioriteras före ingrediensträffar. Ett recept visas högst en gång. Ingrediensträffar visar vilket ordinarie ingrediensnamn som gav träffen.

Sökregistret importeras i klientbygget och fungerar offline med cachad app. `data/i18n` ingår i den kompletta filbackupen och den verifierade återställningen. Kör `node --test test/catalog-search.test.js`, `node scripts/check-i18n-catalog.js <publicerad-katalog.json>`, `node scripts/check-i18n-ui.js`, hela testsviten och produktionsbygget efter ändringar.
