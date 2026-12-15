# Förändringar i release- och driftsättningsflödet

## Utgångsläge

Den föregående inloggningssidans produktionssättning tog 17 min 46,8 sekunder
enligt driftsättningsjournalen. Ny komplett backup tog 10 min 48,8 sekunder och
backupverifieringen 6 min 9,0 sekunder. Sammanlagt var det 16 min 57,8 sekunder,
cirka 95 % av själva driftsättningen. En föregående releaseverifiering tog
29,6 sekunder. Produktionsstatus kontrollerade först processen från den
begränsade körmiljön och krävde sedan en separat systemd-körning; den manuella
felsökningen har ingen exakt tidsmätning.

Produktionsrevisionen vid arbetets start verifierades med `prod:status` som
`cd4b7a5dd9dc4e660521f4d09ce45a3365c30859`, katalog
`/home/oscar/projects/matrik-production`. Ändringarna har arbetats fram i en
separat release-arbetskopia från den revisionen. Ingen produktionsåtgärd har
körts.

## Genomförda ändringar

- Lade till `npm run release:scope -- --from PROD_SHA`. Det kräver en ren
  arbetskopia och att produktionsrevisionen är en anfader till HEAD. Rapporten
  visar commitantal, ändrade filer, tillägg/borttagningar och riskklass så att
  en bred release kan avgränsas innan den fullständiga verifieringen.
- Tog bort JSX-händelseattribut som ensamt riskutlösande mönster. En ny
  händelsehanterare klassas fortsatt som utökad risk om den inte är en exakt
  flyttad bindning eller den avgränsade vidarebefordringen av ett selectvärde
  tillsammans med motsvarande flyttade anrop. Ändringar som visar nätverksanrop,
  skrivoperationer, webbläsarlagring, autentiseringsmarkörer eller skyddade
  filvägar kräver fortsatt utökad risk. Okända filvägar och nya
  händelsebindningar klassas fortsatt försiktigt.
- Lade till regressionstest med den faktiska diffen för inloggningssidan.
  Den klassas som normal risk eftersom den flyttar befintlig språkhantering och
  inte ändrar autentisering eller beständig hushållsdata. Tester täcker även
  blandade releaser, nya riskfyllda händelsehanterare och skyddade sökvägar.
- Behöll befintligt code-only-flöde och dess krav på verifierad revision,
  artefakt, journalrefererad lokal rollbackpunkt och färsk status från både
  Drive och Dropbox. Tester visar att code-only blockeras om ett mål eller den
  lokala rollbackpunkten saknas. Utökad risk kräver fortfarande ny komplett
  backup och verifiering av båda externa målen.
- Samlade kontrollen av processens arbetskatalog i `process-cwd.js`. Status,
  driftsättning och kontroll före kodbyte använder samma `systemd --user`
  reservväg vid `EACCES` från `/proc/<pid>/cwd`; om sökvägen inte kan verifieras
  stoppas kontrollen.
- Ändrade utökad backup till en lokalt verifierad export följd av en enda
  skyddad uppladdnings- och återställningsrunda per mål. Tidigare exporterades
  först till båda målen utan deployment-tagg och samma punkt skickades sedan
  igen med skyddstagg. Backupmarkören sätts före den externa överföringen.
- Registrerar tider för lokal export och per mål: uppladdning,
  repositorykontroll, återläsning, filkontroll och isolerad
  databasåterställning. Mätvärden går genom en begränsad JSON-rapport; rå
  leverantörsdiagnostik skickas inte vidare. Mätvärden påverkar inte
  godkännandekraven.
- Behöll fullständig releaseverifiering inklusive hela Linux/PostgreSQL-
  testsviten, backupverktygstester, produktionsbygge och runtimeinstallation.
  Scopekontrollen ska köras före den verifieringen för att undvika att verifiera
  en uppenbart bred eller orelaterad release flera gånger.

## Tidsvinst

**Uppmätt tidigare:** 16 min 57,8 sekunder gick åt till ny komplett backup och
dess verifiering. Resten av den 17 min 46,8 sekunder långa deployen var cirka
49 sekunder, inklusive operatörens bekräftelse.

**Förväntad normal code-only-release:** omkring 49 sekunder under samma
förhållanden, alltså cirka 16 min 58 sekunder snabbare än det tidigare
förloppet. Detta är en uppskattning utifrån de tidigare uppmätta stegen, inte en
ny produktionskörning.

**Förväntad utökad-risk-release:** en hel extra uppladdnings- och
återställningsrunda för båda målen tas bort. Det tidigare `complete-backup`
steget tog 10 min 48,8 sekunder, men journalen separerade inte export från
uppladdning och återläsning. Den faktiska tidsvinsten är därför ännu inte
uppmätt; nya fasvärden ger underlag efter nästa godkända backup/driftsättning.

**Verifieringsordning:** scopekontrollen kan undvika ungefär 30 sekunder per
full verifiering av en release som senare behöver isoleras. Det var tiden för
den onödigt breda verifieringen i föregående arbete. Full verifiering för den
slutliga releasen behålls.

## Säkerhetsgränser

Ingen production deploy, rollback eller databasåterställning har gjorts.
Automatisk riskklassning är avsiktligt konservativ: skyddade vägar, konkreta
data-/säkerhetseffekter, blandade releaser och okända nya beteenden går till
utökad risk. Ingen manuell deklaration om att en ändring är visuell kan sänka
riskklassen. Full verifiering och befintliga data- och rollbackspärrar består.
