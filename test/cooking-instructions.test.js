import test from "node:test";
import assert from "node:assert/strict";
import { instructionParts } from "../src/cooking-instructions.js";

test("numrerad recepttext behåller inledning och avslut utan dubbla siffror", () => {
  assert.deepEqual(instructionParts("Mängder gäller fyra portioner.\n1. Skär grönsakerna.\n2. Koka dem.\nRester kan frysas."), {
    before: ["Mängder gäller fyra portioner."],
    steps: ["Skär grönsakerna.", "Koka dem."],
    after: ["Rester kan frysas."],
  });
});

test("onumrerade instruktioner blir steg utan att ändra texten", () => {
  assert.deepEqual(instructionParts("Skär löken.\nStek den i 5 minuter."), {
    before: [], steps: ["Skär löken.", "Stek den i 5 minuter."], after: [],
  });
});
