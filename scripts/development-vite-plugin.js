import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const prefix = "/__matrik_dev__";
const assetDirectory = path.join(root, "src/dev-assets");
const manifest = {
  id: "/",
  name: "Matrik DEV",
  short_name: "Matrik DEV",
  description: "Privat utvecklingsmiljö för Matrik",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#f6f4ea",
  theme_color: "#9b4a1b",
  prefer_related_applications: false,
  related_applications: [
    { platform: "webapp", url: `${prefix}/manifest.webmanifest`, id: "/" },
  ],
  icons: [
    { src: `${prefix}/icon-192.png?v=3`, sizes: "192x192", type: "image/png", purpose: "any" },
    { src: `${prefix}/icon-512.png?v=3`, sizes: "512x512", type: "image/png", purpose: "any" },
    { src: `${prefix}/icon-192-maskable.png?v=3`, sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: `${prefix}/icon-512-maskable.png?v=3`, sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};

function developmentWorker() {
  let source = fs.readFileSync(path.join(root, "public/sw.js"), "utf8");
  const cachedAssets = [
    "/", "/languages.js", "/language-picker.js", "/language-picker.css", "/om/", "/integritet/", "/es/om/", "/es/integritet/",
    `${prefix}/manifest.webmanifest`,
    `${prefix}/favicon.svg?v=3`,
    `${prefix}/icon-192.png?v=3`,
    `${prefix}/icon-512.png?v=3`,
    `${prefix}/icon-192-maskable.png?v=3`, `${prefix}/icon-512-maskable.png?v=3`,
    "/brand-mark.svg", "/brand-mark.svg?v=3", "/matrik-logo.png?v=3", "/matrik-logo-dark.png?v=3", "/public-navigation.js",
  ];
  const hash = crypto.createHash("sha256")
    .update(source)
    .update(JSON.stringify(manifest))
    .update(fs.readFileSync(path.join(assetDirectory, "favicon.svg")))
    .update(fs.readFileSync(path.join(assetDirectory, "icon-192.png")))
    .update(fs.readFileSync(path.join(assetDirectory, "icon-512.png")))
    .update(fs.readFileSync(path.join(assetDirectory, "icon-192-maskable.png")))
    .update(fs.readFileSync(path.join(assetDirectory, "icon-512-maskable.png")))
    .update(fs.readFileSync(path.join(root, "public/brand-mark.svg")))
    .update(fs.readFileSync(path.join(root, "public/matrik-logo.png")))
    .update(fs.readFileSync(path.join(root, "public/matrik-logo-dark.png")))
    .digest("hex")
    .slice(0, 12);
  source = source
    .replace('"__MATRIK_BUILD__"', JSON.stringify(`dev-${hash}`))
    .replace("__MATRIK_ASSETS__", JSON.stringify(cachedAssets))
    .replaceAll("matrik-shell-", "matrik-dev-shell-")
    .replaceAll("matrik-data-v1", "matrik-dev-data-v1")
    .replaceAll("matrik-images-v1", "matrik-dev-images-v1");
  source = source.replace(
    /\["\/brand-mark\.svg",\s*"\/favicon\.svg",\s*"\/manifest\.webmanifest"\]/,
    JSON.stringify([
      "/brand-mark.svg", "/brand-mark.svg?v=3", "/matrik-logo.png?v=3", "/matrik-logo-dark.png?v=3", "/public-navigation.js",
      `${prefix}/favicon.svg`,
      `${prefix}/manifest.webmanifest`,
      `${prefix}/icon-192.png`,
      `${prefix}/icon-512.png`,
      `${prefix}/icon-192-maskable.png`, `${prefix}/icon-512-maskable.png`,
    ]),
  );
  source = source.replace(
    '  } else if (\n    url.pathname.startsWith("/assets/") ||',
    '  } else if (\n    request.destination === "script" ||\n    request.destination === "style" ||\n    request.destination === "font"\n  ) {\n    event.respondWith(networkFirst(request, SHELL));\n  } else if (\n    url.pathname.startsWith("/assets/") ||',
  );
  if (source.includes("__MATRIK_BUILD__") || source.includes("__MATRIK_ASSETS__"))
    throw new Error("DEV:s service worker kunde inte förberedas.");
  return source;
}

function developmentHtml(html) {
  return html
    .replace("<title>Matrik</title>", "<title>Matrik DEV</title>")
    .replace("</title>", '</title><meta name="application-name" content="Matrik DEV" /><meta name="apple-mobile-web-app-title" content="Matrik DEV" />')
    .replace(/<link rel="icon"[^>]*\/?\s*>/, `<link rel="icon" type="image/svg+xml" href="${prefix}/favicon.svg?v=3" />`)
    .replace(/<link rel="manifest"[^>]*\/?\s*>/, `<link rel="manifest" href="${prefix}/manifest.webmanifest" />`)
    .replace(/<link rel="apple-touch-icon"[^>]*\/?\s*>/, `<link rel="apple-touch-icon" href="${prefix}/icon-192.png?v=3" />`)
    .replace(/<meta name="theme-color"[^>]*\/?\s*>/, '<meta name="theme-color" content="#9b4a1b" />');
}

export function devManifest(origin) {
  if (!origin) return manifest;
  return {
    ...manifest,
    related_applications: manifest.related_applications.map((application) => ({
      ...application,
      id: new URL(manifest.id, origin).href,
    })),
  };
}

export function devServiceWorker() {
  return developmentWorker();
}

export function transformDevelopmentPublicHtml(html) {
  return html.replace(/<meta name="theme-color"[^>]*>/, '<meta name="theme-color" content="#9b4a1b" />');
}

export function transformDevelopmentHtml(html) {
  return developmentHtml(html);
}

export function developmentIdentityPlugin() {
  const assets = new Map([
    [`${prefix}/favicon.svg`, ["favicon.svg", "image/svg+xml"]],
    [`${prefix}/icon-192.png`, ["icon-192.png", "image/png"]],
    [`${prefix}/icon-512.png`, ["icon-512.png", "image/png"]],
    [`${prefix}/icon-192-maskable.png`, ["icon-192-maskable.png", "image/png"]],
    [`${prefix}/icon-512-maskable.png`, ["icon-512-maskable.png", "image/png"]],
  ]);
  return {
    name: "matrik-development-identity",
    apply: "serve",
    transformIndexHtml: transformDevelopmentHtml,
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.method !== "GET" && request.method !== "HEAD") return next();
        let pathname;
        try { pathname = new URL(request.url || "/", "http://vite.local").pathname; }
        catch { return next(); }
        // Vite's SPA fallback otherwise serves the authenticated app at these URLs.
        const publicPages = new Set(["/om/", "/integritet/", "/es/om/", "/es/integritet/"]);
        if (publicPages.has(pathname)) {
          const file = path.join(root, "public", pathname, "index.html");
          if (!fs.existsSync(file)) return next();
          const html = transformDevelopmentPublicHtml(fs.readFileSync(file, "utf8"));
          response.statusCode = 200;
          response.setHeader("Content-Type", "text/html; charset=utf-8");
          response.setHeader("Cache-Control", "no-cache");
          response.end(request.method === "HEAD" ? undefined : html);
          return;
        }
        let body;
        let type;
        if (pathname === `${prefix}/manifest.webmanifest`) {
          const referer = request.headers.referer;
          const firstHeaderValue = (value) => String(value || "").split(",")[0].trim();
          const host = firstHeaderValue(request.headers["x-forwarded-host"] || request.headers.host);
          const forwardedProtocol = firstHeaderValue(request.headers["x-forwarded-proto"]);
          const protocol = forwardedProtocol || (request.socket?.encrypted ? "https" : "http");
          const origin = referer ? new URL(referer).origin : new URL(`${protocol}://${host}`).origin;
          body = Buffer.from(JSON.stringify(devManifest(origin), null, 2));
          type = "application/manifest+json; charset=utf-8";
        } else if (pathname === `${prefix}/sw.js`) {
          body = Buffer.from(developmentWorker());
          type = "text/javascript; charset=utf-8";
          response.setHeader("Service-Worker-Allowed", "/");
        } else {
          const asset = assets.get(pathname);
          if (!asset) return next();
          body = fs.readFileSync(path.join(assetDirectory, asset[0]));
          type = asset[1];
        }
        response.statusCode = 200;
        response.setHeader("Content-Type", type);
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("Content-Length", body.length);
        response.end(request.method === "HEAD" ? undefined : body);
      });
    },
  };
}
