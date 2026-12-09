import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

test("Service Worker visar sparad plan och bild när servern försvinner", async () => {
  const planUrl = "/api/households/123e4567-e89b-42d3-a456-426614174000/meal-plan?account=123e4567-e89b-42d3-a456-426614174001";
  const source = (
    await fs.readFile(new URL("../public/sw.js", import.meta.url), "utf8")
  )
    .replace("__MATRIK_BUILD__", "test")
    .replace("__MATRIK_ASSETS__", "[]");
  const events = new Map();
  const stores = new Map();
  const cache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return {
      match: async (request) => entries.get(request.url) || null,
      put: async (request, response) => {
        entries.set(request.url, response);
      },
      keys: async () => [...entries.keys()].map((url) => new Request(url)),
      delete: async (request) => entries.delete(request.url),
      addAll: async () => {},
    };
  };
  let offline = false;
  let planRevision = 1;
  let imageFetches = 0;
  const fetch = async (request) => {
    if (offline) throw new TypeError("Failed to fetch");
    const url = new URL(request.url);
    if (url.pathname.endsWith("/meal-plan")) {
      if (request.method === "POST") planRevision++;
      return Response.json({ revision: planRevision });
    }
    if (url.pathname.endsWith("/image")) {
      imageFetches++;
      return new Response(url.searchParams.get("image") || "bilddata");
    }
    return Response.json({ authenticated: true });
  };
  vm.runInNewContext(source, {
    self: {
      location: { origin: "https://matrik.test" },
      addEventListener: (name, handler) => events.set(name, handler),
    },
    caches: {
      open: async (name) => cache(name),
      keys: async () => [...stores.keys()],
      delete: async (name) => stores.delete(name),
    },
    fetch,
    Request,
    Response,
    URL,
    URLSearchParams,
    console,
  });
  const request = async (pathname, method = "GET") => {
    const waits = [];
    let response;
    events.get("fetch")({
      request: new Request(`https://matrik.test${pathname}`, { method }),
      respondWith: (value) => {
        response = value;
      },
      waitUntil: (value) => waits.push(value),
    });
    const result = await response;
    await Promise.all(waits);
    return result;
  };
  assert.equal((await (await request(planUrl)).json()).revision, 1);
  await request(planUrl, "POST");
  await request("/api/recipes/M039/image?size=thumb&v=1");
  await request("/api/recipes/M039/image?size=thumb&image=photo-b&v=photo-b");
  offline = true;
  assert.equal((await (await request(planUrl)).json()).revision, 2);
  assert.equal(
    await (await request("/api/recipes/M039/image?size=thumb&v=1")).text(),
    "bilddata",
  );
  assert.equal(await (await request("/api/recipes/M039/image?size=thumb&image=photo-b&v=photo-b")).text(), "photo-b");
  assert.equal(imageFetches, 2);
  await cache("matrik-shell-test").put(
    new Request("https://matrik.test/"),
    new Response("sparat appskal"),
  );
  offline = false;
  let onlineNavigation;
  events.get("fetch")({
    request: {
      url: "https://matrik.test/?plan=1",
      method: "GET",
      mode: "navigate",
    },
    respondWith: (response) => {
      onlineNavigation = response;
    },
    waitUntil: () => {},
  });
  assert.equal((await (await onlineNavigation).json()).authenticated, true);
  assert.equal(
    await (
      await cache("matrik-shell-test").match(
        new Request("https://matrik.test/"),
      )
    ).clone().text(),
    "sparat appskal",
    "en ny startsida får inte blandas med äldre cachade appfiler",
  );
  offline = true;
  const waits = [];
  let navigation;
  events.get("fetch")({
    request: {
      url: "https://matrik.test/?plan=1",
      method: "GET",
      mode: "navigate",
    },
    respondWith: (response) => {
      navigation = response;
    },
    waitUntil: (promise) => waits.push(promise),
  });
  assert.equal(await (await navigation).text(), "sparat appskal");
  await Promise.all(waits);
  let intercepted = false;
  events.get("fetch")({
    request: {
      url: "https://matrik.test/auth/login",
      method: "GET",
      mode: "navigate",
    },
    respondWith: () => {
      intercepted = true;
    },
    waitUntil: () => {},
  });
  assert.equal(intercepted, false, "OAuth-navigering ska nå servern");
});
