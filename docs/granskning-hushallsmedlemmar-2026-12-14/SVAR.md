# Driftsättningsgranskning av tidigare WIP

Detta dokument beskriver den tidigare WIP-versionen. En ny tvåstegsövergång utvecklas och verifieras separat i releasekopian.

Driftsättning och ändring av produktionsdata är stoppade. Migrering 006 är inte bakåtkompatibel med den nuvarande produktionskoden: äldre kod kan skapa ett medlemskap utan person eller lossa en person utan ersättare, medan den nya databasregeln avvisar sådana transaktioner. Driftflödet kräver en sanningsenlig bedömning av bakåtkompatibilitet. En kompatibel övergång måste utvecklas och verifieras innan migreringen kan köras.

Dessutom kunde `prod:status` inte läsa produktionstjänstens faktiska processkatalog (`EACCES` för `/proc/1344/cwd`), vilket också hindrar driftsättningsverktygets katalogkontroll. Systemd anger `/home/oscar/projects/matrik-production` och aktiv tjänst; Git anger produktionsrevision `4dee47c30b084cec1494a4db0c13e932c04fd034`, men den faktiska processkatalogen kunde inte verifieras. Den senaste kompletta redaktionella backupkörningen är markerad som misslyckad. En aktuell komplett verifierad backup och återställningsmöjlighet har inte kunnat bekräftas.

Den förnyade skrivskyddade kontrollen visar att testkontot fortfarande är aktiv medlem i Mitt hushåll, saknar personkoppling där, inte har skapat någon inbjudan där och har använt en inbjudan. Kontot har tre aktiva medlemskap totalt. Inget medlemskap har avslutats. Testkontots medlemskap i Mitt hushåll ska avslutas först när driftsättningsförutsättningarna är uppfyllda och före migrering 006; själva kontot och övriga medlemskap ska bevaras.

Det överhoppade testet gäller skydd mellan de pausade separata Linux-identiteterna och kräver root samt `MATRIK_INSTALLER_UID_TEST=1`. Det är inte ett test av den aktiva terminaldriftsättningen. Den senaste fulla testkörningen före denna granskning gav 240 godkända, 0 misslyckade och 1 överhoppat; bygget lyckades. Granskningen har lagt till ett test som visar den gamla kodens inkompatibilitet med migreringen.

De nya ändringarna gäller hushåll, personkopplingar, migrering och tillhörande tester och dokumentation. Utgångsrevisionen skiljer sig från produktion även genom ett omfattande separat drift- och behörighetsarbete (61 filer); det måste hanteras uttryckligen innan en produktionsleverans kan uppfylla kravet att undvika orelaterade ändringar. De orelaterade, ocommittade backupändringarna i den ursprungliga utvecklingskopian har bevarats. Ingen produktionsmigrering, produktionsverifiering eller driftsättning har utförts.

Fortsatt arbete: utforma och testa en bakåtkompatibel migreringsövergång, återställ åtkomst till säker verifiering av den körande processens katalog, undersök den misslyckade kompletta backupen och verifiera en aktuell komplett backup och återställning. Först därefter kan testmedlemskapet avslutas, slutlig ren revision verifieras och driftsättningen köras enligt driftflödet.
