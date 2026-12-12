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
    { src: `${prefix}/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
    { src: `${prefix}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
  ],
};

function developmentWorker() {
  let source = fs.readFileSync(path.join(root, "public/sw.js"), "utf8");
  const cachedAssets = [
    "/",
    `${prefix}/manifest.webmanifest`,
    `${prefix}/favicon.svg`,
    `${prefix}/icon-192.png`,
    `${prefix}/icon-512.png`,
    "/brand-mark.svg",
  ];
  const hash = crypto.createHash("sha256")
    .update(source)
    .update(JSON.stringify(manifest))
    .update(fs.readFileSync(path.join(assetDirectory, "favicon.svg")))
    .update(fs.readFileSync(path.join(assetDirectory, "icon-192.png")))
    .update(fs.readFileSync(path.join(assetDirectory, "icon-512.png")))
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
      "/brand-mark.svg",
      `${prefix}/favicon.svg`,
      `${prefix}/manifest.webmanifest`,
      `${prefix}/icon-192.png`,
      `${prefix}/icon-512.png`,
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
  const banner = `<aside id="matrik-dev-banner" role="note" aria-label="Utvecklingsmiljö"><span><strong>DEV</strong><span>Utvecklingsmiljö · testdata</span></span><div id="matrik-deploy-root"></div><a href="https://matrik.se/" target="_blank" rel="noopener noreferrer">Till PROD <span aria-hidden="true">↗</span></a></aside>`;
  const bannerStyle = `<style id="matrik-dev-banner-style">#matrik-dev-banner{position:sticky;top:0;z-index:2000;display:flex;align-items:center;gap:12px;min-height:42px;padding:8px max(14px,env(safe-area-inset-right)) 8px max(14px,env(safe-area-inset-left));background:#9b4a1b;color:#fff;font:600 13px/1.2 system-ui,sans-serif;box-shadow:0 2px 8px #2b160b30}#matrik-dev-banner>span{display:flex;align-items:center;gap:10px;min-width:0;flex:none}#matrik-dev-banner strong{display:inline-grid;place-items:center;min-width:36px;padding:4px 7px;border:1px solid #ffffff99;border-radius:5px;font-size:12px;letter-spacing:.08em}#matrik-deploy-root{flex:1;min-width:0}#matrik-dev-banner>a{flex:none;color:#fff;text-decoration:underline;text-underline-offset:2px}#matrik-dev-banner a:focus-visible{outline:2px solid #fff;outline-offset:3px}@media(max-width:720px){#matrik-dev-banner{flex-wrap:wrap;gap:6px;padding-left:9px;padding-right:9px}#matrik-dev-banner>span{gap:7px}#matrik-deploy-root{flex:1 1 calc(100% - 82px);order:2}#matrik-dev-banner>a{order:3;margin-left:auto}.matrik-deploy-control{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:5px 8px}.matrik-deploy-summary{grid-column:1;min-width:0}.matrik-deploy-button{grid-column:2}.matrik-deploy-feedback,.matrik-deploy-progress{grid-column:1/-1}}</style>`;
  return html
    .replace("<title>Matrik</title>", "<title>Matrik DEV</title>")
    .replace("</title>", '</title><meta name="application-name" content="Matrik DEV" /><meta name="apple-mobile-web-app-title" content="Matrik DEV" />')
    .replace(/<link rel="icon"[^>]*\/?\s*>/, `<link rel="icon" type="image/svg+xml" href="${prefix}/favicon.svg" />`)
    .replace(/<link rel="manifest"[^>]*\/?\s*>/, `<link rel="manifest" href="${prefix}/manifest.webmanifest" />`)
    .replace(/<link rel="apple-touch-icon"[^>]*\/?\s*>/, `<link rel="apple-touch-icon" href="${prefix}/icon-192.png" />`)
    .replace(/<meta name="theme-color"[^>]*\/?\s*>/, '<meta name="theme-color" content="#9b4a1b" />')
    .replace("<body>", `<body>${banner}`)
    .replace("</head>", `${bannerStyle}</head>`);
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

export function transformDevelopmentHtml(html) {
  return developmentHtml(html);
}

export function developmentIdentityPlugin() {
  const assets = new Map([
    [`${prefix}/favicon.svg`, ["favicon.svg", "image/svg+xml"]],
    [`${prefix}/icon-192.png`, ["icon-192.png", "image/png"]],
    [`${prefix}/icon-512.png`, ["icon-512.png", "image/png"]],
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
