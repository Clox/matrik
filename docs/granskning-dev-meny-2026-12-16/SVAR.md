# DEV-meny och publik navigering

Hörnfliken öppnar DEV-menyn med testinloggning, PROD-länk och installation. PWA behåller den orangebruna systemfärgen. Google-knappen har samma utseende som i PROD och visar ett svenskt eller spanskt informationsmeddelande tills en separat DEV-klient har konfigurerats.

Om Matrik och Integritetspolicy har fristående svenska och spanska sidor. Vite kunde tidigare ge appskalet för dessa adresser, och service workern kunde återgå till appskalet vid nätfel. De publika sidorna undantar nu autentiseringsstarten. Laddningstexten är ”Laddar Matrik…” respektive ”Cargando Matrik…”.

## Verifiering

Desktop och båda Android-enheterna testades i webbläsare. Installerad PWA testades på den trådlösa enheten. USB-enheten saknade åtkomst till Tailscale-namnet och kunde testas i webbläsaren via USB. Båda publika sidorna och språken kontrollerades. Google-inloggning mot en riktig klient kunde inte verifieras utan DEV-uppgifter.

PROD:s svenska publika sidor svarade vid direktbesök. Den befintliga service workern kan fortfarande återgå till appskalet vid nätfel. PROD ändrades inte.

Arbetet utgår från den kanoniska utvecklingsgrenen vid `7a5611d`, som innehåller den aktiva produktionsrevisionen `cf947ff`. Den äldre öppnade utvecklingsgrenen har en avvikande historik och har lämnats orörd.

## Återstår för Google

Jag rekommenderar privat `dev.matrik.se` med egen HTTPS-proxy och DNS via Tailscale. Skapa en separat Google Cloud-klient och registrera dess exakta callback när adressen är klar. Den privata tillåtelselistan och klienten konfigureras enligt [Google-guiden](../dev-google-inloggning.md). DNS och Google Cloud har lämnats oförändrade.

Ingen produktionsdriftsättning har gjorts.
