import http from "node:http";

const idPattern = /^[a-f0-9-]{36}$/;
const shaPattern = /^[a-f0-9]{64}$/;
const revisionPattern = /^[a-f0-9]{40}$/;
const maxBodyBytes = 4096;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function headers(response) {
  response.setHeader("Cache-Control", "no-store, max-age=0");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
}

function page(title, body) {
  return `<!doctype html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} · Matrik</title><style>
    *{box-sizing:border-box}body{margin:0;background:#f6f2e9;color:#273329;font:16px/1.5 system-ui,sans-serif}.wrap{max-width:760px;margin:6vh auto;padding:24px}.card{background:#fffdf8;border:1px solid #ded5c7;border-radius:16px;padding:clamp(22px,5vw,42px);box-shadow:0 12px 36px #34241512}.eyebrow{color:#8e4b21;font-size:12px;font-weight:800;letter-spacing:.08em}h1{font:600 clamp(28px,5vw,42px)/1.12 Georgia,serif;margin:12px 0 20px}.label{margin-top:20px;color:#59645b;font-size:13px;font-weight:700}code{display:block;overflow-wrap:anywhere;background:#f1eee7;border-radius:8px;padding:12px;font:13px/1.5 ui-monospace,monospace}.notice{margin:20px 0;padding:14px;border-left:4px solid #d27b32;background:#fff2df}label{display:block;margin:20px 0 8px;font-weight:700}input{width:100%;padding:13px;border:1px solid #91877a;border-radius:8px;font:20px ui-monospace,monospace;letter-spacing:.18em}button{margin-top:14px;border:0;border-radius:8px;background:#783510;color:white;padding:13px 20px;font-weight:800;font-size:15px;cursor:pointer}button:focus-visible,input:focus-visible{outline:3px solid #d27b32;outline-offset:2px}.error{color:#9e291c}.muted{color:#59645b;font-size:14px}
  </style></head><body><main class="wrap"><section class="card">${body}</section></main></body></html>`;
}

export function createDeploymentApprovalServer({ authority, host = "127.0.0.1", port = 4175,
  origin = `http://${host}:${port}` } = {}) {
  if (!authority || typeof authority.proposal !== "function" || typeof authority.approve !== "function")
    throw new Error("Separat godkännandeportal saknar driftauktoritet.");
  const server = http.createServer(async (request, response) => {
    headers(response);
    const expectedHost = `${host}:${port}`;
    if (request.headers.host !== expectedHost) {
      response.writeHead(400, { "content-type": "text/plain; charset=utf-8" }).end("Ogiltig portaladress.");
      return;
    }
    let url;
    try { url = new URL(request.url, origin); }
    catch { response.writeHead(400).end(); return; }
    const match = /^\/approve\/([a-f0-9-]{36})$/.exec(url.pathname);
    if (!match) { response.writeHead(404).end(); return; }
    const id = match[1];
    if (request.method === "GET") {
      const release = await authority.proposal(id);
      if (!release || release.status !== "awaiting_operator") {
        response.writeHead(release?.status === "blocked" ? 409 : 404, { "content-type": "text/html; charset=utf-8" })
          .end(page("Begäran blockerad", `<p class="eyebrow">SEPARAT DRIFTPORTAL</p><h1>Begäran kan inte godkännas</h1><p class="error">${escapeHtml(release?.reason || "Begäran saknas eller har redan använts.")}</p>`));
        return;
      }
      if (!revisionPattern.test(release.revision || "") || !shaPattern.test(release.artifactSha256 || "") ||
          !shaPattern.test(release.sourceTreeSha256 || "") || !revisionPattern.test(release.productionRevision || "")) {
        response.writeHead(500).end("Verifierad revision saknas.");
        return;
      }
      const risk = release.risk?.level === "extended" ? "Utökade skyddskontroller" : "Normal kodändring";
      const markup = page("Godkänn driftsättning", `<p class="eyebrow">SEPARAT DRIFTPORTAL · KRÄVER OSCARS ENGÅNGSKOD</p><h1>Godkänn driftsättning</h1><p>Godkännandet gäller den fullständiga Git-revisionen och verifierade artefakten som visas här. Terminal- eller DEV-behörighet räcker inte.</p><div class="label">Målrevision</div><code>${escapeHtml(release.revision)}</code><div class="label">Produktion vid begäran</div><code>${escapeHtml(release.productionRevision)}</code><div class="label">Byggartefakt SHA-256</div><code>${escapeHtml(release.artifactSha256)}</code><div class="label">Verifierat källträd SHA-256</div><code>${escapeHtml(release.sourceTreeSha256)}</code><div class="label">Riskbedömning</div><p>${risk}</p><div class="notice"><strong>Tester:</strong> Linux/PostgreSQL ${escapeHtml(release.tests?.result || "saknas")} · backupverktyg ${escapeHtml(release.backupTests?.result || "saknas")} · produktionsbygge ${escapeHtml(release.build?.result || "saknas")}</div><form method="post" action="${origin}/approve/${id}"><input type="hidden" name="revision" value="${escapeHtml(release.revision)}"><input type="hidden" name="artifactSha256" value="${escapeHtml(release.artifactSha256)}"><label for="code">Oscars autentiseringsapp, sexsiffrig kod</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" required><button type="submit">Godkänn exakt denna revision</button></form><p class="muted">Begäran går ut ${escapeHtml(new Date(release.expiresAt).toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" }))}. Koden kan användas en gång.</p>`);
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(markup);
      return;
    }
    if (request.method !== "POST" || request.headers.origin !== origin ||
        !String(request.headers["content-type"] || "").startsWith("application/x-www-form-urlencoded")) {
      response.writeHead(403, { "content-type": "text/html; charset=utf-8" })
        .end(page("Avvisat", `<p class="eyebrow">SEPARAT DRIFTPORTAL</p><h1>Begäran avvisad</h1><p class="error">Godkännandet kom inte från den betrodda driftportalen.</p>`));
      return;
    }
    let body = "";
    for await (const chunk of request) {
      body += chunk.toString("utf8");
      if (Buffer.byteLength(body) > maxBodyBytes) {
        response.writeHead(413).end("Begäran är för stor.");
        return;
      }
    }
    const form = new URLSearchParams(body);
    const revision = form.get("revision");
    const artifactSha256 = form.get("artifactSha256");
    const code = form.get("code");
    if (!revisionPattern.test(revision || "") || !shaPattern.test(artifactSha256 || "") || !/^\d{6}$/.test(code || "")) {
      response.writeHead(422, { "content-type": "text/html; charset=utf-8" })
        .end(page("Ogiltig bekräftelse", `<p class="eyebrow">SEPARAT DRIFTPORTAL</p><h1>Bekräftelsen avvisades</h1><p class="error">Revision, artefakt eller engångskod är ogiltig.</p>`));
      return;
    }
    try {
      const result = await authority.approve({ id, revision, artifactSha256, code, requestOrigin: request.headers.origin });
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
        .end(page("Driftsättning startad", `<p class="eyebrow">SEPARAT DRIFTPORTAL</p><h1>Godkännande registrerat</h1><p>Driftsättningen för <code>${escapeHtml(result.revision)}</code> har startats efter verifiering av engångskoden.</p><p class="muted">Den här begäran kan inte användas igen.</p>`));
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 409;
      response.writeHead(status, { "content-type": "text/html; charset=utf-8" })
        .end(page("Godkännande avvisat", `<p class="eyebrow">SEPARAT DRIFTPORTAL</p><h1>Godkännande avvisat</h1><p class="error">${escapeHtml(error?.message || "Begäran kunde inte godkännas.")}</p>`));
    }
  });
  return {
    server,
    listen() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, resolve);
      });
    },
    close() { return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); },
  };
}
