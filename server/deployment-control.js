import net from "node:net";
import path from "node:path";

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export function createDeploymentControl({ socketPath = process.env.MATRIK_DEPLOYMENT_SOCKET ||
  "/run/matrik-deployer/request.sock", timeoutMs = 30000 } = {}) {
  async function request(operation) {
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
        socket.write(`${JSON.stringify(operation)}\n`);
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
    status() { return request({ op: "status" }); },
    propose(revision) { return request({ op: "propose", revision }); },
  };
}
