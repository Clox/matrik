# Språk och PWA: leveranskontroll 2026-12-08

Arbetet utfördes i den isolerade grenen `codex/matrik-i18n-pwa` baserad på produktionsrevision `4c89be9`. Äldre arbetskataloger och deras ocommittade ändringar har lämnats orörda.

## Språk och data

- Personlig språkpreferens lagras i PostgreSQL på kontot och nås via kontoautentiserat API. En lokal kopia ger rätt språk vid snabb start och före inloggning. Tidigare `.local/preferences.json` används inte.
- Svenska och colombiansk spanska delar samma recept- och ingrediens-ID. Samtliga 76 publicerade recept har spanska namn, långa och korta instruktioner. Samtliga 190 ingrediensalternativ och 162 unika anmärkningar och beredningsinstruktioner är översatta. `node scripts/check-i18n-catalog.js` rapporterar inga luckor.
- `node scripts/check-i18n-ui.js` rapporterar inga saknade bokstavliga UI-nycklar. Svensk fallback och varning under utveckling finns kvar som skydd för framtida katalogändringar. Användarskrivna varunamn och kommentarer översätts inte automatiskt.
- Recept- och ingredienssökning täcker båda språk, ID och kortnummer. Datumväljare, inköpslista, mängder, priser, kopiering, delning och export följer det valda språket. Spanskt gränssnitt visar milliliter i stället för deciliter/centiliter; inmatning sparas omräknad utan att ändra grunddata.
- Administrativa och redaktionella verktyg utanför ordinarie hushållsflöde kan fortfarande ha svenska texter.

## PWA

- Installationskontroll finns före inloggning och i Inställningar. Direktprompt används där webbläsaren erbjuder den. Avbrytning behåller installationsmöjligheten.
- Inbyggd iPhone/iPad-guide finns på båda språken. Officiella Apple-källor finns i `docs/pwa-install-sources.md`.
- Automatisk rekommendation visas efter tredje separata besöket. Valen ”Inte nu” och ”Fråga inte igen” sparas lokalt. Installerat läge undertrycker rekommendationen.
- Direktprompt och avbrytning verifierades på fysisk Android. Fysisk iPhone/iPad fanns inte tillgänglig; installationsflödet där återstår att kontrollera praktiskt.

## Praktisk kontroll i isolerad QA-miljö

- Två konton med spanska respektive svenska i samma hushåll behöll separata språkpreferenser. Samma planerade recept-ID, ingrediensbehov och pris visades med rätt språk på respektive konto.
- Datumfältet och kalenderplockaren kontrollerades vid månads- och årsskifte; `2027-01-01` sparades korrekt oberoende av visningsspråk.
- Inventering med 250 ml lagrade 2,5 dl i det gemensamma dokumentet; resterande mängd, inköpslista och pris stämde på båda språken. Kopiering av inköpslistan gav rätt namn och enheter.
- Ett QR-kort med publicerat recept-ID identifierades via bilduppladdning. Offlineändring köades medan QA-servern var avstängd och synkroniserades när den kom tillbaka.
- Svenska och spanska vyer granskades vid 320, 354, 360 och 390 CSS-px, liggande mobil och desktop. Kompakta stegtexter och länkar justerades utan horisontell överströmning.
- Den fullständiga PostgreSQL-baserade testsviten gav 169 godkända och 0 överhoppade tester; produktionsbygget lyckades. Kör dessa kontroller på nytt inför drift enligt leveranslogg.

## Backup

`scripts/backup-instance.js` inkluderar nu `data/i18n` i filarkivet och i listan över filer som måste finnas vid återställningskontroll. Komplett backup omfattar även PostgreSQL-dump, lokala konfigurations- och publikationsfiler samt redaktionella arbetsböcker med `--include-editorial`. Backupskriptet verifierar kontrollsummor och provåterställer både databas och filer.

Google-inloggningens officiella symbol, tidigare e-postmetoder, PostgreSQL-kontoarkitektur och hushållsisolering har bevarats. Inga Quire-statusar har ändrats.
