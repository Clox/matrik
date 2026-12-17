# Gemensam datumväljare

Datumfältet har en sammanhållen kalenderknapp, manuell inmatning, ISO-veckor, snabbval för idag och direktval av månad och år. Dagsmarkeringar, tangentbordsfokus och hovring har egna visuella tillstånd. Datumfält och inköpskalender delar kalenderns rutnät och navigering.

Inventeringen omfattar sex datumfält i planering och kostnadsintervall samt inköpskalendern. Svenska och spanska har verifierats i faktiska Matrik-flöden på dator, surfplatta och mobil.

Den vanliga testsviten gav 312 godkända och 18 överhoppade. Samma 18 hoppades över före ändringen. 17 kräver isolerad PostgreSQL och ett kräver en angiven katalogfil. Fullständig databastestning gav 329 godkända och ett separat katalogprov passerade också. Bygget och Chromium-proven passerade. Safari och fysiska enheter har inte verifierats.

Mängdmotorn och dess kvalitetskontroller har lämnats orörda av datumändringarna. PROD har inte ändrats.

[Verifiering](VERIFIERING.md) · [Dator](01-dator.png) · [Surfplatta](02-surfplatta.png) · [Mobil](03-mobil.png)
