# Leverans: snabbare och säkert releaseflöde

Implementerade förbättringarna i en separat worktree baserad på den verifierade
produktionsrevisionen. Den befintliga arbetskopians ocommittade ändringar har
bevarats. Ingen skarp produktionsdriftsättning, rollback eller
databasåterställning har gjorts.

Ändringarna ligger i en lokal commit på `codex/release-fastpath` och har inte
pushats. Omfångskontrollen mot PROD visade en commit med 22 relevanta filer;
risknivån blev utökad eftersom releasen ändrar backup- och
driftsättningsverktyg.

## Ändringar

- Lade till `npm run release:scope -- --from PROD_SHA`, som före full
  releaseverifiering redovisar commitantal, filomfång, tillägg/borttagningar
  och riskklass. Dokumentationen beskriver hur en bred release avgränsas.
- Tog bort regeln där `onChange` och andra JSX-händelseattribut ensamma
  utlöste utökad risk. Nya händelsebindningar och konkreta data-, nätverks-,
  lagrings- eller autentiseringseffekter förblir utökad risk. Den faktiska
  inloggningsdiffen finns som regressionstest och klassas som normal risk.
- Behöll befintligt code-only-flöde. Tester visar att det blockeras om Drive,
  Dropbox eller den journalrefererade lokala rollbackpunkten saknas. Blandade
  releaser får striktaste risknivån. Utökad risk kräver fortsatt ny komplett
  backup och verifiering av båda externa målen.
- Samordnade processkatalogkontrollen för status och driftsättning via en
  gemensam `systemd --user`-reservväg vid nekad `/proc`-åtkomst. Kontrollen
  misslyckas stängt om tjänstens katalog inte kan bekräftas.
- Tog bort den extra oskyddade uppladdnings- och verifieringsrundan vid
  utökad backup. Den verifierade lokala exporten skickas nu direkt med
  deployment-skydd till båda målen. Export, uppladdning och verifieringsfaser
  loggas per mål; rå leverantörsdiagnostik hålls fortsatt privat.
- Behöll full releaseverifiering, inklusive full testsvit, backupverktygstester,
  produktionsbygge och runtimeinstallation.

## Verifiering och tidsvinst

Riktade tester för riskklassning, login-regressionen, processreservvägen,
releaseomfång, code-only-spärrar, backupmätning och produktionsflödessimulering
passerade: 29 Node-tester och 10 backupverktygstester. Slutlig
`npm run release:verify -- --target FULL_SHA` passerade på exakt ren HEAD:
244 Node-tester, 21 backupverktygstester, produktionsbygge och
runtimeinstallation.

Den läsbara PROD-kontrollen visade fortsatt revision
`cd4b7a5dd9dc4e660521f4d09ce45a3365c30859` och noll ändrade filer i
produktionskatalogen.

Tidigare uppmätt deploytid var 17 min 46,8 sekunder, varav backup och
verifiering tog 16 min 57,8 sekunder. En normal code-only-release uppskattas
därför till cirka 49 sekunder under motsvarande förhållanden, en möjlig
tidsvinst på cirka 16 min 58 sekunder. För utökad risk tas en hel extra
uppladdnings-/återställningsrunda bort; den gamla journalen delar inte upp
exporten från leverantörsstegen, så den vinsten är ännu inte exakt uppmätt.
Full releaseverifiering behålls; scopekontrollen kan undvika cirka 30 sekunder
för varje bred verifiering som annars skulle behöva göras om.

Se [analysen](ANALYS.md) och de uppdaterade driftinstruktionerna i
[`docs/utvecklingsmiljo.md`](../utvecklingsmiljo.md) och
[`docs/backupinfrastruktur.md`](../backupinfrastruktur.md).
