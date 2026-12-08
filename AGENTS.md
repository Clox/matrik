# Säker utveckling av Matrik

Innan ett nytt utvecklingsuppdrag påbörjas ska Codex:

1. Kontrollera aktuell arbetskatalog, Git-branch, HEAD och remote.
2. Kontrollera vilken revision produktionen faktiskt kör, inklusive tjänstens arbetskatalog.
3. Hämta aktuell information från GitHub och kontrollera eventuella nyare relevanta ändringar på remote.
4. Säkerställa att utvecklingsgrenen innehåller den senaste driftsatta produktionsrevisionen.
5. Identifiera och bevara ocommittade ändringar.
6. Säkerställa att den befintliga testsviten finns kvar.

Om arbetsversionen är äldre eller avviker från produktionen ska skillnaden redas ut innan implementationen fortsätter. Använd aldrig en äldre lokal checkout som utgångspunkt enbart för att den råkar vara den öppnade arbetskatalogen.

Inför driftsättning ska Codex på nytt kontrollera att inga senare produktionsändringar skrivs över eller förloras. Bevara produktionsdata och verifiera komplett backup och återställning enligt driftinstruktionerna.
