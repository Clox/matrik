import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { demoFoodArt } from "./demo-food-art.js";

// Capture the real UI using only the isolated development login. Never accepts PROD.
const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1]; };
const language = option("--language") || "sv";
if (!["sv", "es"].includes(language)) throw new Error("Välj sv eller es.");
const labels = language === "es" ? {
  Planering: "Planificación", Inköp: "Compras", Tidigare: "Anterior",
  "Ändra inventering": "Modificar el inventario",
  "Slutför inventering och visa inköpslista": "Finalizar el inventario y mostrar la lista de compras",
} : {};
const labelFor = label => labels[label] || label;
const origin = new URL(option("--url") || "http://127.0.0.1:27146");
if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || !origin.port)
  throw new Error("Använd en uttrycklig HTTP-port på 127.0.0.1 för DEV.");
const status = await (await fetch(new URL("/api/status", origin))).json();
if (!status.devLoginAvailable || status.authenticated) throw new Error("Isolerad DEV-inloggning krävs.");
const login = await fetch(new URL("/auth/dev/login", origin), {
  method: "POST", headers: { origin: origin.origin, "content-type": "application/json" },
  body: JSON.stringify({ account: "member" }),
});
if (!login.ok) throw new Error("DEV-inloggningen misslyckades.");
const cookies = login.headers.getSetCookie().filter(cookie => /^matrik_session=[a-f0-9]{64}/.test(cookie));
if (!cookies.length) throw new Error("DEV-session saknas.");
const cookie = cookies[0].split(";")[0];
const session = await (await fetch(new URL("/api/status", origin), { headers: { cookie } })).json();
if (!session.testAccount || session.systemAdmin || !session.csrf) throw new Error("Syntetiskt medlemskonto krävs.");
const setLanguage = async value => {
  const response = await fetch(new URL("/api/account/language", origin), {
    method: "PATCH", headers: { cookie, origin: origin.origin, "content-type": "application/json", "x-matrik-csrf": session.csrf },
    body: JSON.stringify({ language: value }),
  });
  if (!response.ok) throw new Error("Kunde inte ändra testspråk.");
};
const out = path.resolve(option("--out") || ".local/demo-screenshots");
if (!out.startsWith(path.resolve(".local") + path.sep)) throw new Error("Spara först under .local.");
await fs.mkdir(out, { recursive: true, mode: 0o700 });
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "matrik-demo-chrome-"));
const chrome = spawn(process.env.CHROME_BIN || "google-chrome", ["--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let socket;
try {
  if (session.language !== language) await setLanguage(language);
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; break; }
    catch { await sleep(100); }
  }
  if (!port) throw new Error("Chrome kunde inte startas.");
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data), task = pending.get(message.id);
    if (message.method === "Fetch.requestPaused") {
      const { requestId, request } = message.params;
      const id = /\/api\/recipes\/([MD]\d+)\/image/.exec(new URL(request.url).pathname)?.[1];
      void (async () => {
        const image = await demoFoodArt(id || "");
        await send("Fetch.fulfillRequest", { requestId, responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "image/webp" }],
          body: image.toString("base64") });
      })().catch(() => send("Fetch.failRequest", { requestId, errorReason: "Failed" }).catch(() => {}));
      return;
    }
    if (!task) return;
    pending.delete(message.id);
    message.error ? task.reject(new Error(message.error.message)) : task.resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error("Kunde inte läsa demovyn.");
    return result.result.value;
  };
  const waitFor = async expression => {
    for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(150); }
    const view = await evaluate(`location.pathname + location.search + ' ' + document.body.innerText.slice(0, 1000)`);
    throw new Error(`Demovyn svarade inte för ${expression}: ${view}`);
  };
  const click = async label => {
    const expression = `Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === ${JSON.stringify(labelFor(label))})`;
    await waitFor(`Boolean(${expression})`);
    await evaluate(`(${expression}).click()`);
    await sleep(500);
  };
  const capture = async name => {
    // Capture the example interface without the development corner control.
    await evaluate(`(()=>{const tools=document.querySelector('.matrik-dev-tools'); if(tools) tools.style.display='none';})()`);
    await sleep(500);
    const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await fs.writeFile(path.join(out, `${name}.png`), Buffer.from(shot.data, "base64"), { mode: 0o600 });
  };
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setBypassServiceWorker", { bypass: true });
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Fetch.enable", { patterns: [{ urlPattern: "*/api/recipes/*/image*", requestStage: "Request" }] });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("matrik.language.prelogin", ${JSON.stringify(language)})` });
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  for (const cookie of cookies) {
    const first = cookie.split(";")[0], separator = first.indexOf("=");
    await send("Network.setCookie", { name: first.slice(0, separator), value: first.slice(separator + 1), url: origin.origin, path: "/", httpOnly: /httponly/i.test(cookie) });
  }
  await send("Page.navigate", { url: origin.origin + "/?matrik-demo=1" });
  await waitFor(`Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === ${JSON.stringify(labelFor("Planering"))})`);
  await waitFor(`Boolean(document.querySelector('.household-switcher summary'))`);
  await evaluate(`document.querySelector('.household-switcher summary').click()`);
  await click("Familjen Andersson");
  await sleep(700);
  await waitFor(`!document.querySelector('#matrik-dev-banner')`);
  if (await evaluate(`Array.from(document.querySelectorAll('.settings-link')).some(el => el.textContent.trim() === 'Administration')`))
    throw new Error("Demokontot får inte visa systemadministration.");
  await click("Planering");
  await capture("planering");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await capture("planering-mobil");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await click("Inköp");
  await waitFor(`Boolean(document.querySelector('.meal-shopping-panel'))`);
  if (await evaluate(`Array.from(document.querySelectorAll('button')).some(b => b.textContent.trim() === ${JSON.stringify(labelFor("Slutför inventering och visa inköpslista"))})`))
    await click("Slutför inventering och visa inköpslista");
  await waitFor(`Boolean(Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === ${JSON.stringify(labelFor("Ändra inventering"))}))`);
  await capture("inkopslista");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await capture("inkopslista-mobil");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 1040, deviceScaleFactor: 2, mobile: true });
  await capture("inkopslista-mobil-djup");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await click("Ändra inventering");
  await capture("inventering");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await capture("inventering-mobil");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await click("Slutför inventering och visa inköpslista");
  console.log(`Demobilder sparade i ${out}`);
} finally {
  if (session.language && session.language !== language) await setLanguage(session.language);
  socket?.close();
  chrome.kill();
  await sleep(500);
  await fs.rm(profile, { recursive: true, force: true });
}
