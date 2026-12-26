# Granskning av arbetskopior

Tio äldre arbetskopiors kod finns redan i produktionshistoriken. Menyändringen från `matrika-menu-dismiss` har sammanförts med aktuell DEV i `codex/matrik-worktree-review-2026-12-26`. En konflikt löstes med den nyare hushållslogiken bevarad.

Privata lokala filer och granskningsfiler från de tio kopiorna har kopierats utanför Git och hashverifierats, totalt 1 376 filer. Originalen finns kvar. Testsviten gav 349 godkända och ett överhoppat test. Menyn kontrollerades också i desktop- och mobilwebbläsare.

**Ingen driftsättning eller radering har gjorts.** `matrik-production` ska behållas. De elva föreslagna städkandidaterna står i [rapporten](./RAPPORT.md). Driftsättning och radering behöver separata uttryckliga godkännanden.
