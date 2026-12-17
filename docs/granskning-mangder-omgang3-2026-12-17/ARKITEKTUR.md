# Arkitektur och regelmodell

[Regler och register](../../data/culinary-quantity.json) beskriver naturlig enhet, användning, precision, intervall och absoluta och relativa toleranser. [Mängdmotorn](../../shared/quantity-engine.js) behåller grundvärdet och beräknar ett praktiskt värde. [Köksreglerna](../../shared/culinary-quantity.js) väljer ett enkelt steg inom båda toleranserna. Känsliga användningar kan få egna regler. Positiva mängder försvinner inte vid avrundning.

Recept, instruktioner, inventering, inköpsbehov och kostnad använder samma praktiska mängd. [Inköpslistan](../../shared/shopping-list.js) drar av innehav före separat förpackningsavrundning. Nettovikt och avrunnen vikt hålls isär. Okänd densitet omvandlas inte.

Förpackningsposter har marknad, produkt, referenstyp, nettovikt, eventuell avrunnen vikt och källa. En framtida hushållspreferens kan välja en produktreferens. Referenser för ris och bacon har begränsad räckvidd. Äldre receptreferenser är uttryckligen avgränsade och källmärkta.

[Hushållsskyddet](../../shared/catalog-privacy.js) projicerar bort äldre privata rader från den globala katalogen. Nya fasta hushållsrader sparas i det behörighetskontrollerade hushållets plan. Den äldre källan bevaras tills ägarskapet är klarlagt. Administrativa regler versionshanteras och kan förhandsgranskas.

[Instruktionsreferenser](../../shared/instruction-quantities.js) delar praktiska totaler mellan moment. Kvalitativa fördelningar behålls. Källfingeravtryck skyddar referenser när recepttext ändras.
