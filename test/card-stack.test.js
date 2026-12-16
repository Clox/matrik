import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

const source = await fs.readFile(new URL("../public/card-stack.js", import.meta.url), "utf8");
async function showStack(ids, minimumCards) {
  const elements = [];
  let requests = 0, visible = false;
  const stack = { append: (...items) => elements.push(...items),
    closest: () => ({ classList: { add: name => { visible = name === "has-cards"; } } }) };
  const cards = ids.map(id => ({ id, front: id.slice(1).padStart(64, "0") + ".webp" }));
  await vm.runInNewContext(source, {
    document: { querySelector: () => stack, createElement: tag => tag === "img" ? { decode: async () => {} } :
      { append(image) { this.image = image; } } },
    fetch: async () => { requests++; return { ok: true, json: async () => ({ cards, width: 630, height: 880, minimumCards }) }; },
  });
  return { urls: elements.map(item => item.image.src), requests, visible };
}
test("önskad ordning är fast med M001 längst fram", async () => {
  const first = await showStack(["M039", "M013", "M001", "M007"]);
  const second = await showStack(["M007", "M001", "M039", "M013"]);
  assert.equal(first.requests, 1);
  assert.equal(first.visible, true);
  assert.deepEqual(first.urls, second.urls);
  assert.deepEqual(first.urls.map(url => Number(url.match(/0+(\d+)\.webp/)[1])), [39, 13, 1]);
});
test("endast tillgängliga unika kort används och DEV kan visa två", async () => {
  assert.equal((await showStack(["M007", "M039"])).visible, false);
  const dev = await showStack(["M007", "M039", "M039"], 2);
  assert.equal(dev.visible, true);
  assert.equal(new Set(dev.urls).size, 2);
});
