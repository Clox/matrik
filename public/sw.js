/* The asset list and build id are replaced by scripts/build-sw.js. */
const BUILD = "__MATRIK_BUILD__";
const ASSETS = __MATRIK_ASSETS__;
const SHELL = `matrik-shell-${BUILD}`;
const DATA = "matrik-data-v1";
const IMAGES = "matrik-images-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("matrik-shell-") && key !== SHELL)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

const isImage = (url) => /^\/api\/recipes\/[^/]+\/image$/.test(url.pathname);
const isData = (url) =>
  ["/api/status", "/api/catalog"].includes(url.pathname) ||
  /^\/api\/households\/[0-9a-f-]+\/meal-plan$/.test(url.pathname);

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function imageResponse(request, event) {
  const cache = await caches.open(IMAGES);
  const cached = await cache.match(request);
  const update = fetch(request).then(async (response) => {
    if (response.ok) {
      try {
        await cache.put(request, response.clone());
      } catch {
        // Cache storage is best effort when the device is short of space.
      }
    }
    return response;
  });
  if (cached) {
    event.waitUntil(update.catch(() => {}));
    return cached;
  }
  return update;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method === "POST" &&
    url.origin === self.location.origin &&
    /^\/api\/households\/[0-9a-f-]+\/meal-plan$/.test(url.pathname)
  ) {
    event.respondWith(
      (async () => {
        const response = await fetch(request);
        if (response.ok)
          event.waitUntil(
            caches
              .open(DATA)
              .then((cache) =>
                cache.put(
                  new Request(new URL(`${url.pathname}${url.search}`, self.location.origin)),
                  response.clone(),
                ),
              )
              .catch(() => {}),
          );
        return response;
      })(),
    );
    return;
  }
  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  // Public information pages must never fall back to the authenticated app shell.
  if (["/om/", "/integritet/", "/es/om/", "/es/integritet/"].includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const key = new Request(new URL(url.pathname, self.location.origin));
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(key, response.clone()).catch(() => {});
        return response;
      } catch {
        return await cache.match(key) || new Response("Sidan är inte tillgänglig offline. / Página no disponible sin conexión.", {
          status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    })());
    return;
  }
  // OAuth must reach the server; returning the app shell traps installed PWAs.
  if (url.pathname.startsWith("/auth/")) return;
  if (isImage(url)) {
    event.respondWith(imageResponse(request, event));
  } else if (isData(url) && !url.searchParams.has("probe")) {
    event.respondWith(networkFirst(request, DATA));
  } else if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL);
        const shellRequest = new Request(new URL("/", self.location.origin));
        let networkResponse;
        try {
          networkResponse = await fetch(request);
          if (networkResponse.ok) return networkResponse;
        } catch {
          // Use the complete shell from the last successful installation.
        }
        const cached = await cache.match(shellRequest);
        if (cached) return cached;
        if (networkResponse) return networkResponse;
        return fetch(request);
      })(),
    );
  } else if (
    url.pathname.startsWith("/assets/") ||
    ["/matrik-logo.png", "/matrik-logo-dark.png", "/matrik-symbol.png", "/public-navigation.js", "/languages.js", "/language-picker.js", "/language-picker.css",
      "/information.css", "/card-stack.js", "/icon-192.png", "/icon-512.png",
      "/icon-192-maskable.png", "/icon-512-maskable.png"].includes(url.pathname) ||
    ["/brand-mark.svg", "/favicon.svg", "/manifest.webmanifest"].includes(
      url.pathname,
    )
  ) {
    event.respondWith(
      caches
        .open(SHELL)
        .then((cache) => cache.match(request))
        .then((cached) => cached || fetch(request)),
    );
  }
});
