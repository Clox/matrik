# Verifiering

Kataloggranskningen kördes mot publicerad katalog och jämfördes med b6f6297. Den omfattar 13 050 mängdberäkningar och 4 560 instruktionsrenderingar vid 14 portionsantal från 1 till 100. En skyddad ingrediens kontrollerades separat utan identifierare i rapporten.

Jämförelsen finns i JAMFORELSE.csv.gz. INSTRUKTIONER.json.gz innehåller renderade instruktioner för tre och åtta portioner på svenska och spanska i båda versionerna. FLAGGOR.json redovisar 123 fall med del av ägg och 30 fall med okänd förpackning. Äggdelar har vägledning om att vispa upp ägget. Förpackningsfallen kräver redaktionellt underlag.

Chrome kördes mot isolerad lokal DEV på 127.0.0.1:32296 med separat databas. 608 receptvyer kontrollerades för 76 recept, två språk, två portionsantal och två instruktioner. Layouten kontrollerades vid 1440, 1024, 768, 390 och 320 CSS-pixlar. Inga JavaScript-fel eller horisontella överflöden observerades. Desktop visade två kolumner, övriga testbredder staplade innehållet. Bilderna är PNG i dubbel pixeltäthet och visar ingrediensdelen av Tacos. Efter körningen togs två gamla baconnoter och en familjenot bort. Bildmaterialet uppdaterades.

Den fullständiga Linux/PostgreSQL-sviten, backupsviten, produktionsbygget och installationen av körningsberoenden verifieras för leveransrevisionen med release:verify. Slutligt utfall redovisas i SVAR.md och i privat verifieringsunderlag under .local/verified-releases.
