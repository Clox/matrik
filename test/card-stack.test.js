import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

const source = await fs.readFile(new URL("../public/card-stack.js", import.meta.url), "utf8");
async function showStack(random) {
  const elements = [];
  let requests = 0, visible = false;
  const stack = { append: (...items) => elements.push(...items),
    closest: () => ({ classList: { add: name => { visible = name === "has-cards"; } } }) };
  const cards = Array.from({ length: 5 }, (_, i) => ({
    id: "M00" + i, front: String(i).repeat(64) + ".webp",
  }));
  const document = {
    querySelector: () => stack,
    createElement: tag => tag === "img" ? { decode: async () => {} } :
      { append(image) { this.image = image; } },
  };
  await vm.runInNewContext(source, {
    document, Math: { random, floor: Math.floor },
    fetch: async () => { requests++; return { ok: true, json: async () => ({ cards, width: 630, height: 880 }) }; },
  });
  return { urls: elements.map(item => item.image.src), requests, visible };
}
test("kortstapeln väljer tre olika kort en gång per sidladdning", async () => {
  const first = await showStack(() => 0);
  const second = await showStack(() => .99);
  assert.equal(first.requests, 1);
  assert.equal(second.requests, 1);
  assert.equal(first.visible, true);
  assert.equal(new Set(first.urls).size, 3);
  assert.equal(new Set(second.urls).size, 3);
  assert.notDeepEqual(first.urls, second.urls);
});

test("kortstapeln kan visa två olika aktiva kort när bara två är publicerade", async () => {
  const elements = [];
  let visible = false;
  const stack = { append: (...items) => elements.push(...items),
    closest: () => ({ classList: { add: name => { visible = name === "has-cards"; } } }) };
  const cards = Array.from({ length: 2 }, (_, i) => ({ id: "M00" + i, front: String(i).repeat(64) + ".webp" }));
  await vm.runInNewContext(source, {
    document: { querySelector: () => stack, createElement: tag => tag === "img" ? { decode: async () => {} } :
      { append(image) { this.image = image; } } },
    Math, fetch: async () => ({ ok: true, json: async () => ({ cards, width: 630, height: 880, minimumCards: 2 }) }),
  });
  assert.equal(visible, true);
  assert.equal(new Set(elements.map(item => item.image.src)).size, 2);
});
