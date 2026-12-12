# Matrik #77 — driftsatt

Produktionssättningen är genomförd till `fb306f5ed5c16dfd59a776909ce0c334895100e9`, en verifierad efterföljare till ändringen `fa67476`. Föregående produktionsrevision var `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`. Produktionsjournalen registrerar bytet och inga databasmigreringar behövdes.

Det standardiserade flödet passerade `npm run test:full` och `npm run build`. Före driftsättning skapades och verifierades den fullständiga backupen `/home/oscar/.local/share/matrik-production-backups/2026-12-12T10-28-20-663Z`. Den skyddade deploy-snapshoten skickades till Drive och Dropbox; båda målen klarade Restic-kontroll, filverifiering och isolerat databasåterställningsprov. Backupens deploy-skydd är kvar.

Efter start rapporterade `prod:status` aktiv tjänst, rätt produktionskatalog och exakt måltrevisionshash. `prod:check`, startsidan och `/api/status` fungerade. Fingerprinten för `household_plans` efter driftsättningen matchade förebackupen, vilket bekräftar att inventering, inköpslista och historik är bevarade (24 måltider och 16 historikposter i backupens sammanräkning).

Produktionssidan granskades på den fysiska Android-enheten i 1240 × 2772. Planeringskostnaden visades både kompakt och expanderad; inköpshistoriken visades stängd och öppen. Inventeringsvyn visade blandat läge `25 av 39` och en enda grön separator mellan `Alla` och första ingrediensen. Inga produktionsdata ändrades vid den visuella kontrollen.

Före driftsättning kontrollerades Urval, Inventering och Inköpslista med kostnadsraden öppen/stängd; `Alla` omarkerad, delvis markerad och helt markerad; historiken öppen/stängd; samt svenska och spanska.

Desktopens visuella granskning godkändes före driftsättning på samma kodversion och dess skärmbilder finns nedan. En separat desktopbild från produktionssessionen kunde inte tas eftersom Codex webbläsaranslutning nekades av lokal nätverkspolicy.

## Granskningsunderlag

[Granskningsmapp](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/) · [VERIFIERING.md](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/VERIFIERING.md)

### Desktop — godkänd före driftsättning

![Desktop: Urval och expanderad planeringskostnad](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/desktop-urval-kostnad-oppnad.png)

![Desktop: Inköpshistorik öppen](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/desktop-historik-oppnad.png)

### Produktion — fysisk Android

![Produktion: Inköp, inventering, Alla delvis markerad och historik stängd](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/mobile-production-inventering.png)

![Produktion: Planeringskostnad expanderad](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/mobile-production-kostnad-oppnad.png)

![Produktion: Inköpshistorik öppen](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/mobile-production-historik-oppnad.png)
