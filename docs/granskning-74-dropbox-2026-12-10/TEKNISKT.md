# Matrik #74 – oberoende Dropbox-kopia, arbetsstatus 2026-12-10

## Verifierat

- Dropbox-rclone-remote är auktoriserad via Oscars befintliga konto. `rclone about` rapporterade 2 023 424 096 770 byte ledigt av 2 310 021 316 608 byte totalt. Inget nytt abonnemang har införts.
- Ett separat krypterat Restic-repository finns på `rclone:matrik-dropbox:Backups/Matrik/restic`, repository-ID börjar `b85b366390`. Det använder eget lösenord och är inte en lokalt synkroniserad Dropbox-mapp.
- En syntetisk testfil har säkerhetskopierats, kontrollerats med `restic check --read-data`, återlästs via en rclone-konfiguration som bara innehåller Dropbox, och jämförts med ursprunglig hash. Testsnapshotet är `b18adb84aeaf66cceedcacb03da228290f0cb7785a5de86f63ae3d2bb5502795`.
- Den lokala privata filen `~/.config/matrik-backup/Matrik-Recovery-Kit.txt` har kompletterats med separat Dropbox-lösenord, repositoryadress, full rclone-konfiguration och återställningsinstruktioner. Filen är 0600. Inga hemligheter ligger i Git.
- Bitwarden har en befintlig Secure Note ”Matrik Recovery Kit”, men den hade vid kontroll ännu inte den nya Dropbox-delen. Oscar har ombetts att ersätta innehållet och kontrollera noteringen på en annan enhet. **Inga verkliga Matrik-data får laddas upp innan den bekräftelsen.**

## Förberedd kod, ej aktiverad i produktion

`scripts/backup-multi.py` anropar befintlig lokal runner en gång per körning och därefter befintlig offsite-backup för Drive och Dropbox var för sig. PostgreSQL-dump och eventuell redaktionell Google-export görs en gång. Respektive leverantör har eget repository, lösenord, rclone-konfiguration och statusfil. Ett leverantörsfel blockerar inte uppladdningsförsöket till det andra målet. Äldsta olösta uppladdningspunkt sparas för återförsök och skyddas i `backup-retention-plan.js`. Nyare lyckad uppladdning ersätter behovet av den äldre väntande punkten.

`scripts/backup-monitor.py` kan läsa båda statusfilerna och avisera efter 48 timmar utan operativ punkt, åtta dagar utan redaktionell punkt eller kritiskt lokalt diskutrymme. `prod:deploy` kan, endast med befintlig opt-in-spärr och privat tvåmålsfil, begära skyddad uppladdning till båda; minst ett verifierat mål krävs för att passera spärren. Aktiv produktion använder inte denna kodväg och den befintliga lokala rollbackpunkten ligger kvar.

Testat: fyra Python-test för felisolering och väntande punkt; riktade Node-test för lokal gallringsplan; hela `npm test` gav 185 godkända, 13 överhoppade, 0 fel. Ingen verklig extern gallring, lokal radering eller produktionsaktivering har gjorts.

## Nästa steg efter Oscars bekräftelse

1. Kopiera de historiska Drive-snapshoten till Dropbox med `restic copy`; bevara `historical` och `deployment`-taggar och dokumentera ID-par.
2. Säkerhetskopiera då aktuell komplett operativ och redaktionell produktionspunkt om någon saknas i den kopierade historiken.
3. Kör `restic check --read-data` och isolerade fullständiga återställningsprov via Dropbox-konfiguration utan Drive. Kontrollera PostgreSQL, manifest, filhash, källarkiv och unikt gammalt `.local`-innehåll.
4. Mät faktisk Dropbox-förbrukning efter kopiering och jämför med Drive; kontrollera att kritiska original ingår.
5. Uppdatera `RADERINGSKANDIDATER.md` med Dropbox-ID och verifieringsresultat. Ingen lokal radering sker utan separat uttryckligt godkännande av listan.

Efter verifieringen krävs fortfarande ett särskilt beslut för aktivering av den nya automatiska produktionsbackupen, lokal radering och verklig extern gallring. Migrerad historik är tills vidare skyddad av `historical`.
