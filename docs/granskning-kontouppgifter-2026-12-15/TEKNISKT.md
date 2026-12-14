# Tekniskt underlag

I `MatrikDialog` går det nu att välja `showCancel={false}`. Standardvärdet är `true`, så övriga informations- och bekräftelsedialoger behåller sin befintliga Avbryt-knapp. Kontouppgiftsdialogen väljer bort knappen men behåller `onCancel` för Escape/backdrop-stängning och använder **Stäng** som primär åtgärd.

Kontouppgifterna är semantisk definition list (`dl`, `dt`, `dd`) med lokal CSS: diskret 12 px rubrik, 3 px mellanrum, 12 px mellan fält och `overflow-wrap:anywhere` för långa värden. Befintlig dialogbredd och Matriks färg- och knappstil används.

Granskningen gjordes på `http://127.0.0.1:5184/?settings=hushall` med det syntetiska DEV-ägarkontot. Desktopbilden är en beskärning av 1265 × 712 och mobilbilden av 375 × 812; text och knapp är läsbara och dialogen ryms i mobilhöjden. Bilderna finns i `desktop.png` och `mobile.png`.

`npm run build` passerade. Efter UI-committen startades `matrik-dev.service` om; `dev:status` visade arbetskopia och aktiv appkod på `5e1e6ca7f3fd0bdda21c5a405eb058ecd0122202`. Webben (`127.0.0.1:5184`) och API (`127.0.0.1:4184/api/status`) svarade HTTP 200; den separata DEV-databasen och datakatalogen bevarades. Ändringen är endast i frontend och driftsattes inte i PROD.
