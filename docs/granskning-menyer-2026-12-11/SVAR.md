# Åtgärdade menyer

Åtgärdat i den separata worktreen `/home/oscar/projects/matrika-menu-dismiss` på grenen `codex/close-menus-outside`.

- Hushållsväxlaren och hushållens åtgärdsmenyer stängs nu vid klick utanför, Escape eller webbläsarnavigering. Escape återför tangentbordsfokus till menyknappen.
- Måltidskortets meny stängs nu även när man klickar på en annan kontroll i samma kort. Tidigare räknades hela kortet som en del av menyn.
- Inköpslistans alternativmeny och datumväljaren hade redan fungerande stängning vid klick utanför.

`git diff --check` passerade. Testerna och appbygget kördes inte; testsviten med 55 testfiler finns kvar. Produktionsstatus kontrollerades: tjänsten kör från `/home/oscar/projects/matrik-production` på revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`, som är en förfader till utvecklingsgrenen. Ingen driftsättning gjordes.

Kodändringen committades som `1bbad0c` (`Fix outside dismissal for anchored menus`) och pushades till `origin/codex/close-menus-outside`.

Granskningen och ändringsunderlaget finns i [granskningsmappen](</home/oscar/projects/matrika-menu-dismiss/docs/granskning-menyer-2026-12-11>) och [SVAR.md](</home/oscar/projects/matrika-menu-dismiss/docs/granskning-menyer-2026-12-11/SVAR.md>). Mappen innehåller 2 filer.
