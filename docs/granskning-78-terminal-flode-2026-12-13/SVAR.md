# Matrik #78 – manuella driftkommandon

Manuell rollback och reconcile är återställda som lokala terminalkommandon. Kodrevisionen `eebed3168490fb01527a1f5a2a2d20f1ce04489d` har fullständigt verifierats och pushats till `codex/matrik-shopping-hierarchy`.

## Kommandon

- `npm run prod:rollback -- --target fb306f5ed5c16dfd59a776909ce0c334895100e9 --queues-clear` – använd efter en senare driftsättning vars senaste journalpost anger `fb306f5...` som `from`. Kräver kontrollerade offlineköer och lokal bekräftelse `ROLLBACK`.
- `npm run prod:reconcile -- --target TARGET_SHA --from PREVIOUS_SHA [--backup-dir PATH]` – endast när exakt målrevision redan kör friskt och dess journalpost saknas. Kräver lokal bekräftelse `AVSTÄM`; utökad risk kräver komplett markerad backup.

Rollback kontrollerar senaste journalpostens exakta revisionspar, frånvaro av migreringar, produktionsstatus och hash för den privata sparade kodartefakten. Vid utökad risk tas en ny komplett backup och jämförs med backupen från före driftsättningen. Ett fel vid kodbyte, hälsa eller journalföring försöker återställa och hälsokontrollera den tidigare aktiva koden. Inget kommando återställer äldre produktionsdata. Reconcile skriver endast journalen efter kontroll av aktiv revision, frisk tjänst, verifieringsunderlag, installerad byggnad och rollbackartefakt.

## Verifiering

- Full verifiering för `eebed3168490fb01527a1f5a2a2d20f1ce04489d`: 238 tester, 237 godkända och 1 villkorligt överhoppat; backuptester 12/12; produktionsbygge och runtimeinstallation godkända. Total tid 35,185 s.
- Isolerade driftprov: 17/17 fokuserade test godkända. En riktig separat tjänsteprocess installerades, startades om och hälsokontrollerades med temporära filer. Rollback till `fb306f5ed5c16dfd59a776909ce0c334895100e9` lyckades utan backup för normal kodrisk och bevarade datakontrollfilen. Ett simulerat hälsoproblem under rollback återställde den nyare aktiva koden och lämnade data oförändrad.
- Produktion kontrollerades före och efter och är fortsatt aktiv på `fb306f5ed5c16dfd59a776909ce0c334895100e9` i `/home/oscar/projects/matrik-production`. Ingen verklig driftsättning eller rollback kördes. Quire-statusar ändrades inte.
