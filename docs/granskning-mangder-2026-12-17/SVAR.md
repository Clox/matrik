# Matrik i DEV

Mängdmotorn är integrerad i recept, inventering, inköp och kostnadsberäkning. Administrationen stöder profiler, undantag, simulering och versionsåtergång. Kalender, receptlista och språkinställningar har uppdaterats.

Katalogen med 190 ingredienser och 76 recept har jämförts. 30 registerposter har granskningsfrågor. M001 och M002 har delvis strukturerade instruktioner. Osäkra omräkningar och övriga fritextreferenser väntar på redaktionell granskning.

PostgreSQL-testsviten, backuptesterna och bygget har godkänts. Chrome verifierade portionsändring, språkbyte, simulering, inventering, inköp och bevarad historik i isolerad DEV. PROD är oförändrad. Ändringarna är integrerade i kanonisk DEV och pushade till GitHub.

[Arkitektur](ARKITEKTUR.md) · [Verifiering](VERIFIERING.md) · [Register](REGISTER.md) · [Jämförelse](JAMFORELSE.md)
