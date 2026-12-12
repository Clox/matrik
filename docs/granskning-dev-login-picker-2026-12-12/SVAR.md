# DEV-kontoväljare

Kontoväljaren finns nu på DEV:s inloggningssida. Välj **Testadministratör** eller **Testmedlem** så loggas du in direkt med det syntetiska testkontot.

Väljaren visas bara i DEV och bara på inloggningssidan. API:t tillåter endast de två testkontona och kontrollerar att det kör mot `matrik_dev` med rollen `matrik_dev_app`. PROD har inte fått någon ändring; den kör vidare från `/home/oscar/projects/matrik-production` på revision `f0aeccd6d72f822a44d47fdbd9ad7b452a59f139`.

Alla enheter som har Tailscale-åtkomst till DEV kan välja testadministratören.

DEV fortsätter att använda [Tailscale-adressen](https://lenovard.tailc13527.ts.net:8444/); ingen DNS- eller nätverkskonfiguration ändrades. Frontendens HMR och API:ts automatiska omstart tog ändringarna. Syntax, översättningsfil och diffkontroll passerade. Inloggningsflödet med faktiskt kontoval kördes inte end-to-end och testsviten kördes inte.

Skärmbilder: [desktop](desktop-dev-login.png) och [Android](android-dev-login.png). Mer verifieringsinformation finns i [VERIFIERING.md](VERIFIERING.md).
