import net from "node:net";
import os from "node:os";
import path from "node:path";

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export function createDeploymentControl({ socketPath = process.env.MATRIK_DEPLOYMENT_SOCKET ||
  path.join(os.homedir(), ".local", "share", "matrik-production", "runner.sock"), timeoutMs = 30000 } = {}) {
  async function request(accountId, operation) {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection(socketPath);
      let response = "";
      let settled = false;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        error ? reject(error) : resolve(value);
      };
      socket.setTimeout(timeoutMs);
      socket.once("connect", () => {
        socket.write(`${JSON.stringify({ ...operation, accountId: String(accountId) })}\n`);
      });
      socket.on("data", (part) => {
        response += part.toString("utf8");
        if (Buffer.byteLength(response) > MAX_RESPONSE_BYTES)
          return finish(Object.assign(new Error("Driftsättningsstatusen överskred storleksgränsen."), { status: 502 }));
        const newline = response.indexOf("\n");
        if (newline < 0) return;
        try {
          const result = JSON.parse(response.slice(0, newline));
          if (!result.ok) return finish(Object.assign(new Error(result.error || "Driftsättningskomponenten avvisade begäran."), { status: result.status || 502 }));
          finish(null, result.value);
        } catch {
          finish(Object.assign(new Error("Driftsättningskomponenten skickade ogiltig status."), { status: 502 }));
        }
      });
      socket.once("error", (error) => finish(Object.assign(new Error("Den lokala driftsättningskomponenten är inte tillgänglig."), { status: error.code === "ENOENT" || error.code === "ECONNREFUSED" ? 503 : 502 })));
      socket.once("timeout", () => finish(Object.assign(new Error("Den lokala driftsättningskomponenten svarade inte i tid."), { status: 504 })));
      socket.once("end", () => {
        if (response && !response.includes("\n")) finish(Object.assign(new Error("Driftsättningskomponenten avslutade utan ett komplett svar."), { status: 502 }));
      });
    });
  }

  return {
    status(account) { return request(account.id, { op: "status" }); },
    job(account, id) { return request(account.id, { op: "job", id }); },
    start(account, input) { return request(account.id, { op: "start", ...input }); },
  };
}
