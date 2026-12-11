# Granskning av små menyer

## Fynd och ändringar

- Hushållsväxlaren och hushållens tre typer av åtgärdsmenyer saknade hantering för klick utanför. De använder nu `DismissibleDetails`, som stänger vid pekning utanför, Escape och webbläsarnavigering. Escape återför fokus till sammanfattningsknappen.
- Måltidskortets åtgärdsmeny ignorerade pekningar i hela kortet. Den ignorerar nu bara pekningar inne i själva menyn, så andra kontroller i kortet stänger menyn.
- Inköpslistans alternativmeny och datumväljaren hade redan egen stängning vid klick utanför och lämnades oförändrade.
- Ingen layout eller text ändrades.

## Miljö och kontroller

- Arbetet ligger i worktree `/home/oscar/projects/matrika-menu-dismiss` på grenen `codex/close-menus-outside`.
- Produktionsstatus kontrollerades utan ändring: tjänsten kör från `/home/oscar/projects/matrik-production` på revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`. Den revisionen är förfader till utvecklingsgrenen.
- GitHub hämtades före arbetet; den öppnade utvecklingsgrenen låg aktuell mot sin remote. Arbetskopian var ren före ändringen.
- `git diff --check` passerade. Testsviten finns kvar med 55 testfiler; tester och appbygge kördes inte.
- Ingen driftsättning gjordes.

## Filer i granskningsmappen

Mappen innehåller `GRANSKNING.md` och `SVAR.md` (2 filer, gräns: 20).
