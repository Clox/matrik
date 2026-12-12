# Matrik #77 klar

Planeringskostnaden ligger nu kompakt i inköpsflödets gemensamma panel, direkt under stegindikatorn. Kalenderns kostnadspanel och kostnadsberäkningarna är oförändrade. `Alla` är tydligare utan större kontrollrad, och den extra tunna separatorn efter raden är borttagen. Inköpshistorikens knapp och funktion är oförändrade.

Verifiering: `npm run test:full` passerade 202/202 tester, `npm run build` lyckades och `git diff --check` är godkänd. Den visuella granskningen omfattade desktop och mobil viewport (375 × 812), Urval / Inventering / Inköpslista, kostnadsraden öppen och stängd, historiken öppen och stängd, `Alla` omarkerad / delvis / helt markerad samt svenska och spanska. Mobilgranskningen gjordes i responsiv webbläsarviewport, inte på fysisk Android.

Ändringarna är committade och pushade till `origin/codex/matrik-shopping-hierarchy` (implementation: `fa67476`). Ingen produktionsdriftsättning gjordes. Produktion rapporterades separat på revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`.

Granskningsmapp: [granskning-77-inkop-hierarki-2026-12-12](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/) · [VERIFIERING.md](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/VERIFIERING.md) · [SVAR.md](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/SVAR.md)

## Skärmbilder

**Desktop**

![Desktop: Urval med expanderad planeringskostnad](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/desktop-urval-kostnad-oppnad.png)

![Desktop: Inköpshistorik öppen](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/desktop-historik-oppnad.png)

![Desktop: Inköpslista och kontrollraden Alla](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/desktop-inkopslista-svenska.png)

**Mobil**

![Mobil: Inköpslista och kontrollraden Alla](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/mobile-inkopslista-svenska.png)

![Mobil: Expanderad planeringskostnad](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/mobile-kostnad-oppnad.png)

![Mobil: Inköpslista på spanska](/home/oscar/projects/matrika/docs/granskning-77-inkop-hierarki-2026-12-12/mobile-inkopslista-espanol.png)
