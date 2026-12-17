# Datumväljaren förbättrad

Kalendern återför fokus till knappen när användaren väljer ett datum eller trycker Escape. Den stängs när fokus lämnar fältet. Inaktiverade och skrivskyddade datumfält kan inte ändras via kalenderknappen.

Ändringarna finns på den separata grenen `codex/date-field-accessibility`, baserad på `d386c0e`. Mängdmotorn och kvalitetslogiken är orörda. Kanonisk DEV och PROD ändrades inte av detta arbete.

Chromium-provet passerade, inklusive datumval, Escape inuti dialog, fokus, skrivskydd och inaktivering. Testsviten gav 302 godkända och 18 överhoppade tester. Bygget lyckades med en varning om stora JavaScript-paket. Webbläsarprovet kördes i en isolerad testvy med Matrik-stilar.

[Granskningsunderlag](.) · [Dator](01-dator.png) · [Mobil](02-mobil.png)
